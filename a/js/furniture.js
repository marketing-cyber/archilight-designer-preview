// Furniture and wall features per room type, so lamps have somewhere to sit and light has
// something to land on. Plan coordinates in metres: x along the length (0 = left wall),
// y along the width (0 = back wall). A piece is an axis-aligned box: centre (x, y), footprint
// w × d, height h; `top` = a lamp can stand on it; `back` = side its backrest faces (−1 = toward y = 0).

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r2 = (v) => Math.round(v * 100) / 100;
const GAP = 0.05;

const piece = (kind, label, x, y, w, d, h, top = false, extra = {}) => ({ kind, label, x: r2(x), y: r2(y), w: r2(w), d: r2(d), h, top, ...extra });
const plant = (x, y, h = 1.5) => piece('plant', 'Plant', x, y, 0.5, 0.5, h);

function spread(n, lo, hi) {
  if (n <= 0) return [];
  const step = (hi - lo) / n;
  return Array.from({ length: n }, (_, i) => lo + step * (i + 0.5));
}

function stools(n, x0, x1, y, back) {
  return spread(n, x0, x1).map((x) => piece('stool', 'Stool', x, y, 0.4, 0.4, 0.68, false, { back }));
}

const LAYOUTS = {
  living(L, W) {
    const sw = clamp(L * 0.56, 1.6, 2.85), sd = 0.95, sy = GAP + sd / 2;
    const cw = Math.min(1.2, sw * 0.55), cy = sy + sd / 2 + 0.45 + 0.3;
    const bd = Math.min(1.8, W * 0.4);
    return [
      piece('rug', 'Rug', L / 2, W * 0.47, Math.min(L - 0.9, sw + 1), Math.min(2.8, W - 0.65), 0.01),
      piece('sofa', 'Sofa', L / 2, sy, sw, sd, 0.78, false, { back: -1 }),
      piece('side-table', 'Side table', L / 2 - sw / 2 - 0.3, 0.3, 0.45, 0.45, 0.52, true),
      piece('side-table', 'Side table', L / 2 + sw / 2 + 0.3, 0.3, 0.45, 0.45, 0.52, true),
      piece('coffee-table', 'Coffee table', L / 2, cy, cw, 0.6, 0.33, true),
      piece('sideboard', 'Sideboard', L - GAP - 0.225, W - 0.5 - bd / 2, 0.45, bd, 0.72, true),
      piece('lounge', 'Lounge chair', L / 2 - sw / 2 + 0.04, cy + 0.66, 0.88, 0.88, 0.75),
      plant(L - 0.46, 1.28, 1.86),
    ];
  },
  bedroom(L, W) {
    const bw = L < 2.8 ? 1.4 : Math.min(1.84, L * 0.47), bd = 2.1;
    return [
      piece('rug', 'Rug', L / 2, W / 2, Math.min(L - 0.7, bw + 1.2), Math.min(W - 0.6, 2.55), 0.01),
      piece('bed', 'Bed', L / 2, GAP + bd / 2, bw, bd, 0.55, false, { back: -1 }),
      piece('nightstand', 'Bedside table', L / 2 - bw / 2 - 0.32, 0.36, 0.45, 0.4, 0.52, true),
      piece('nightstand', 'Bedside table', L / 2 + bw / 2 + 0.32, 0.36, 0.45, 0.4, 0.52, true),
      piece('dresser', 'Chest of drawers', L - GAP - 0.25, W - 0.4 - 0.6, 0.5, 1.2, 0.85, true),
      piece('bench', 'Bench', L / 2, 2.49, bw * 0.81, 0.43, 0.43),
      plant(0.47, W - 0.45, 1.46),
    ];
  },
  kitchen(L, W) {
    const iw = clamp(L * 0.54, 1.2, 2.6), iy = GAP + 0.6 + 1.1 + 0.45;
    return [
      piece('counter', 'Bench', L / 2, GAP + 0.3, L - 2 * GAP, 0.6, 0.9, true),
      piece('island', 'Island', L / 2, iy, iw, 0.9, 0.9, true),
      ...stools(Math.max(1, Math.floor(iw / 0.6)), L / 2 - iw / 2, L / 2 + iw / 2, iy + 0.45 + 0.27, 1),
      plant(0.46, W - 0.44, 1.38),
    ];
  },
  dining(L, W) {
    const tw = clamp(L * 0.45, 1.2, 2.4), td = 0.95;
    const chairs = [];
    for (const x of spread(Math.max(1, Math.floor(tw / 0.6)), L / 2 - tw / 2, L / 2 + tw / 2)) {
      chairs.push(piece('chair', 'Chair', x, W / 2 - td / 2 - 0.3, 0.45, 0.45, 0.82, false, { back: -1 }));
      chairs.push(piece('chair', 'Chair', x, W / 2 + td / 2 + 0.3, 0.45, 0.45, 0.82, false, { back: 1 }));
    }
    return [
      piece('rug', 'Rug', L / 2, W / 2, Math.min(L - 0.6, tw + 1.4), Math.min(W - 0.6, td + 1.6), 0.01),
      piece('dining-table', 'Dining table', L / 2, W / 2, tw, td, 0.75, true),
      ...chairs,
      piece('sideboard', 'Sideboard', L / 2, GAP + 0.225, Math.min(1.8, L * 0.4), 0.45, 0.78, true),
      plant(L - 0.48, 0.5, 1.77),
    ];
  },
  office(L, W) {
    const cols = clamp(Math.floor((L - 0.8) / 2.3), 1, 3);
    const rows = W >= 5 ? 2 : 1;
    const out = [];
    // Leave a cross aisle behind the chairs and a wall library beyond it.
    for (const y of spread(rows, 0.56, W - 0.75)) for (const x of spread(cols, 0.56, L - 0.56)) {
      out.push(piece('desk', 'Desk', x, y, 1.62, 0.76, 0.74, true));
      out.push(piece('task-chair', 'Chair', x, y + 0.73, 0.57, 0.57, 0.95, false, { back: 1 }));
    }
    if (L >= 4) out.push(piece('library', 'Library', L / 2, 0.22, Math.min(6.4, L - 1.5), 0.34, 1.96));
    out.push(plant(L - 0.46, 0.52, 1.79), plant(0.47, W - 0.5, 1.48));
    return out;
  },
  retail(L, W) {
    const out = [piece('shelving', 'Wall shelving', L / 2, 0.25, L - 0.4, 0.4, 2.2)];
    // Unequal groups of plinths leave a central walk through the gallery.
    const cols = L >= 6 ? 2 : 1, rows = W >= 5.5 ? 2 : 1;
    for (const [r, y] of spread(rows, 0.9, W - 0.4).entries()) {
      for (const [c, x] of spread(cols, 0.33, L - 0.33).entries()) {
        const long = r === c;
        out.push(piece('display', 'Display plinth', x, y + (long ? -0.25 : 0.25),
          long ? 1.86 : 1.02, 0.92, long ? 0.62 : 0.96, true, { variant: 2 * r + c }));
      }
    }
    if (L >= 7 && W >= 5.5) {
      out.push(piece('display', 'Display plinth', L / 2, 1.36, 1.55, 0.75, 0.52, true, { variant: 4 }));
    }
    out.push(plant(L - 0.55, W * 0.53, 1.84));
    return out;
  },
  hospitality(L, W) {
    const bw = Math.min(L * 0.46, 4), bx = 0.45 + bw / 2;
    const out = [
      piece('bar', 'Bar counter', bx, GAP + 0.3, bw, 0.6, 1.05, true),
      ...stools(Math.max(1, Math.floor(bw / 0.78)), bx - bw / 2, bx + bw / 2, 0.94, 1),
    ];
    if (L >= 6 && W >= 4.8) {
      const run = Math.min(5, L - bw - 1.7), mid = L - run / 2 - 0.55;
      out.push(piece('banquette', 'Banquette', mid, 0.38, run, 0.66, 1.06));
      for (const x of spread(Math.floor(run / 1.3), mid - run / 2, mid + run / 2)) {
        out.push(piece('cafe-table', 'Table', x, 1.16, 0.72, 0.72, 0.75, true),
          piece('chair', 'Chair', x, 1.87, 0.48, 0.48, 0.8, false, { back: 1 }));
      }
    }
    const cols = clamp(Math.floor(L / 2.5), 1, 4), rows = W >= 7 ? 2 : 1;
    for (const [row, y] of spread(rows, W >= 4.8 ? 2.5 : 1.26, W - 0.22).entries()) {
      for (const [i, x] of spread(cols, 0.37, L - 0.37).entries()) {
        const cy = y + (i % 2 ? 0.18 : -0.18);
        out.push(piece('cafe-table', 'Table', x, cy, 0.84, 0.84, 0.75, true));
        // Turn alternating pairs across the room to open a route to the bar.
        const across = (i + row) % 2 && L / cols >= 2.38;
        for (const back of [-1, 1]) {
          const offset = back * 0.74;
          out.push(piece('chair', 'Chair', across ? x + offset : x, across ? cy : cy + offset,
            0.48, 0.48, 0.8, false, { back, yaw: across ? Math.PI / 2 : 0 }));
        }
      }
    }
    out.push(plant(0.52, W - 0.52, 1.74));
    return out;
  },
  corridor(L, W) {
    return [
      ...(W >= 1.2 ? [piece('rug', 'Runner', L / 2, W / 2 + (W >= 1.4 ? 0.15 : 0), L - 1.2, Math.min(0.94, W - 0.65), 0.01)] : []),
      ...(W >= 1.4 ? [piece('console', 'Console table', L / 2, GAP + 0.175, Math.min(1.65, L * 0.5), 0.35, 0.8, true)] : []),
    ];
  },
};

const overlaps = (a, b) => Math.abs(a.x - b.x) * 2 < a.w + b.w + GAP && Math.abs(a.y - b.y) * 2 < a.d + b.d + GAP;
const fits = (p, L, W) => p.w > 0.2 && p.d > 0.2 && p.x - p.w / 2 >= 0 && p.x + p.w / 2 <= L && p.y - p.d / 2 >= 0 && p.y + p.d / 2 <= W;

// Pieces that don't fit the room, or would collide with an earlier piece, are left out.
export function furnitureFor(room, size) {
  const { length: L, width: W } = size;
  const make = LAYOUTS[room] || (() => []);
  const kept = [];
  for (const p of make(L, W)) {
    if (!fits(p, L, W)) continue;
    if (['shelving', 'library', 'plant'].includes(p.kind)) p.h = Math.min(p.h, (size.height ?? 2.6) - 0.45);
    if (p.kind === 'plant' && p.x < 0.8 && W >= 2.4 && Math.abs(p.y - W / 2) < Math.min(W * 0.225, 1.1) + 0.36) continue;
    if (p.kind !== 'rug' && kept.some((q) => q.kind !== 'rug' && overlaps(p, q))) continue;
    kept.push(p);
  }
  return kept.map((p, i) => ({ id: `f${i + 1}`, ...p }));
}

// Things on the walls: a window on the left wall and a picture above the main back-wall piece.
// { kind, face, along (centre along the wall), h (centre height), w, hgt }
export function wallFeatures(room, size, furniture) {
  const { length: L, width: W, height: H } = size;
  const out = [];
  if (room !== 'corridor' && W >= 2.4) {
    const w = clamp(W * 0.45, 0.9, 2.2);
    const sill = 0.9, top = Math.min(2.25, H - 0.25);
    out.push({ kind: 'window', face: 'w', along: r2(W / 2), h: r2((sill + top) / 2), w: r2(w), hgt: r2(top - sill) });
  }
  const anchor = ['sofa', 'bed', 'sideboard', 'console'].map((k) => furniture.find((f) => f.kind === k && f.y - f.d / 2 < 0.3)).find(Boolean);
  if (anchor) {
    const bottom = anchor.kind === 'bed' ? 1.265 : anchor.h + 0.25;
    const hgt = Math.min(room === 'bedroom' ? 0.72 : 1.04, H - bottom - 0.42);
    if (hgt >= 0.4) {
      const w = r2(Math.min(2.16, anchor.w * 0.9, hgt * 2.25));
      out.push({ kind: 'art', face: 'n', along: anchor.x, h: r2(bottom + hgt / 2), w, hgt: r2(hgt) });
    }
  }
  const booth = furniture.find((f) => f.kind === 'banquette');
  if (booth && H > 2.45) {
    out.push({ kind: 'art', face: 'n', along: booth.x, h: 1.66, w: r2(booth.w * 0.72), hgt: 0.81 });
  }
  if (['office', 'retail', 'hospitality'].includes(room) && W >= 4) {
    out.push({ kind: 'art', face: 'e', along: W * 0.55, h: 1.42, w: Math.min(3.2, W * 0.46), hgt: Math.min(1.4, H - 1.62) });
  }
  // A corridor reads as one with doors: two along each long wall (clear of the console and
  // its picture in the middle) and one at the far end.
  if (room === 'corridor') {
    const door = (face, along) => ({ kind: 'door', face, along: r2(along), h: 1.05, w: 0.9, hgt: 2.1 });
    if (L >= 6) out.push(door('n', L * 0.15), door('n', L * 0.85), door('s', L * 0.3), door('s', L * 0.7));
    if (W >= 1.1 && H >= 2.3) out.push(door('w', W / 2));
  }
  return out;
}

// Height of the highest lamp-friendly top under (x, y), or 0 for the floor.
export function supportAt(furniture, x, y) {
  let h = 0;
  for (const p of furniture) {
    if (p.top && Math.abs(x - p.x) <= p.w / 2 && Math.abs(y - p.y) <= p.d / 2) h = Math.max(h, p.h);
  }
  return h;
}

// True if (x, y) is under a solid piece (rugs don't count).
export function blockedAt(furniture, x, y, margin = 0) {
  return furniture.some((p) => p.kind !== 'rug' && Math.abs(x - p.x) <= p.w / 2 + margin && Math.abs(y - p.y) <= p.d / 2 + margin);
}
