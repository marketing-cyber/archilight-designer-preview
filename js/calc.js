// Lighting maths for the planner. Units: metres, lumens, lux, candela.
// Estimate only — not a certified lighting calculation.

export const MF = 0.8;             // maintenance factor
export const COVE_UF = 0.3;        // indirect cove light reaching the working plane
export const SPACING_RATIO = 1.4;  // max spacing / mounting height
export const BEAM_SPACING = 1.2;   // max spacing / the beam's pool diameter (2 · Hm · tan(beam / 2))
export const DIRECT_SHARE = 0.7;   // heatmap: share shaped by point calc, rest = inter-reflection
export const NARROW_ROOM = 2.5;    // narrower than this (m): one centred row of downlights
export const MAX_DOWNLIGHTS = 60;  // most downlights a room gets (more only in very big rooms, see downlightCap)
export const MIN_UNIFORMITY = 0.4; // U0 = Emin / Eavg on the working plane

// Utilisation factor by room index K, for recessed downlights in a room with typical
// reflectances (ceiling 0.7, walls 0.5, floor 0.2). A generic table, not product photometry.
const UF_TABLE = [
  [0.6, 0.40], [0.8, 0.46], [1.0, 0.51], [1.25, 0.56], [1.5, 0.60],
  [2.0, 0.65], [2.5, 0.68], [3.0, 0.70], [4.0, 0.73], [5.0, 0.75],
];

// Room index K = L·W / (Hm·(L + W)); Hm = height of the lights above the working plane.
export function roomIndex(length, width, mountHeight) {
  return (length * width) / (Math.max(0.1, mountHeight) * (length + width));
}

export function utilisationFactor(k) {
  if (k <= UF_TABLE[0][0]) return UF_TABLE[0][1];
  for (let i = 1; i < UF_TABLE.length; i++) {
    const [k1, u1] = UF_TABLE[i];
    if (k <= k1) {
      const [k0, u0] = UF_TABLE[i - 1];
      return u0 + ((u1 - u0) * (k - k0)) / (k1 - k0);
    }
  }
  return UF_TABLE[UF_TABLE.length - 1][1];
}

export const roomUF = (length, width, mountHeight) => utilisationFactor(roomIndex(length, width, mountHeight));

export function lumenCount(targetLux, area, lumens, uf) {
  if (!(area > 0) || !(lumens > 0)) throw new RangeError('area and lumens must be positive');
  if (!(uf > 0)) throw new RangeError('uf must be positive');
  return Math.max(1, Math.ceil((targetLux * area) / (lumens * uf * MF)));
}

export function lumenMethodLux(count, lumens, area, uf) {
  return (count * lumens * uf * MF) / area;
}

// Widest gap between downlights: 1.4 × mounting height, and no wider than 1.2 × the pool a
// beam of `beamDeg` lights on the working plane (so a narrow beam leaves no dark gaps).
export function maxSpacing(mountHeight, beamDeg) {
  const byHeight = SPACING_RATIO * mountHeight;
  if (!(beamDeg > 0)) return byHeight;
  return Math.min(byHeight, BEAM_SPACING * 2 * mountHeight * Math.tan((beamDeg * Math.PI) / 360));
}

// Most downlights for a floor area: 60, or one per 1.2 m² in a very big room.
export const downlightCap = (area) => Math.max(MAX_DOWNLIGHTS, Math.ceil(area / 1.2));

// Columns × rows for at least `count` downlights: the smallest even grid that keeps within
// `spacing` and roughly follows the room's shape. A room narrower than NARROW_ROOM gets one
// centred row. Never more than `cap`: when the count or the spacing needs more, the grid is
// the biggest even one within the cap.
export function gridShape(count, length, width, spacing, cap = downlightCap(length * width)) {
  const along = length >= width;
  const long = along ? length : width, short = along ? width : length;
  const want = Math.max(1, Math.round(count));
  if (short < NARROW_ROOM) {
    const n = Math.min(cap, Math.max(Math.ceil(long / spacing), want));
    return along ? { nx: n, ny: 1 } : { nx: 1, ny: n };
  }
  const minX = Math.max(1, Math.ceil(length / spacing)), minY = Math.max(1, Math.ceil(width / spacing));
  const spaced = minX * minY <= cap; // the spacing limit can be met within the cap
  if (spaced && minX * minY >= want) return { nx: minX, ny: minY };
  const skew = (nx, ny) => { const r = (length / nx) / (width / ny); return Math.max(r, 1 / r); };
  let best = null;
  for (let nx = spaced ? minX : 1; nx <= cap; nx++) {
    for (let ny = spaced ? minY : 1; nx * ny <= cap; ny++) {
      const n = nx * ny, k = skew(nx, ny);
      if (k > 2) continue;
      // Meets the count: fewest lights wins. Short of it (capped): most lights wins.
      const score = spaced && n >= want ? n : 1e6 - n;
      if (!best || score < best.score || (score === best.score && k < best.k)) best = { nx, ny, score, k };
    }
  }
  return best ? { nx: best.nx, ny: best.ny } : { nx: Math.min(minX, cap), ny: 1 };
}

// True when an nx × ny grid keeps within `spacing` (a single row only counts along its length).
export function gridSpaced(nx, ny, length, width, spacing) {
  const tol = 1e-9;
  if (Math.min(length, width) < NARROW_ROOM) return (length >= width ? length / nx : width / ny) <= spacing + tol;
  return length / nx <= spacing + tol && width / ny <= spacing + tol;
}

export function gridPoints(nx, ny, length, width) {
  const pts = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) pts.push({ x: ((i + 0.5) * length) / nx, y: ((j + 0.5) * width) / ny });
  }
  return pts;
}

// Even grid over an L × W room: half spacing to the walls, spacing capped by the beam and height.
export function gridLayout(count, length, width, mountHeight, beamDeg) {
  const { nx, ny } = gridShape(count, length, width, maxSpacing(mountHeight, beamDeg));
  return gridPoints(nx, ny, length, width);
}

// Downlights for a room: the lumen-method count on an even grid, then a row or column more
// while the light on the working plane is patchy (U0 < 0.4), up to the cap.
// `room` = { length, width, height, plane, lux }. `capped`: the room stays darker than the target.
// `patchy`: the beam is too narrow for the cap, so the lights end up further apart than it needs,
// or the light stays uneven (U0 < 0.4) even at the cap.
export function planDownlights(room, lumens, beamDeg) {
  const { length: L, width: W, height: H, plane, lux } = room;
  const area = L * W, mount = H - plane;
  const uf = roomUF(L, W, mount);
  const need = lumenCount(lux, area, lumens, uf);
  const cap = downlightCap(area);
  const spacing = maxSpacing(mount, beamDeg);
  let { nx, ny } = gridShape(need, L, W, spacing, cap);
  const single = Math.min(L, W) < NARROW_ROOM;
  const u0 = (cols, rows) => illuminanceGrid({ length: L, width: W, height: H, plane },
    gridPoints(cols, rows, L, W).map((p) => ({ ...p, lm: lumens, beam: beamDeg })), 0, { border: workBorder(L, W) }).uniformity;
  let u = u0(nx, ny);
  for (let k = 0; k < 20 && u < MIN_UNIFORMITY; k++) {
    // Add to the direction with the wider gaps (a single row only grows along its length).
    const addX = single ? L >= W : L / nx >= W / ny;
    const next = addX ? [nx + 1, ny] : [nx, ny + 1];
    if (next[0] * next[1] > cap) break;
    [nx, ny] = next;
    u = u0(nx, ny);
  }
  const count = nx * ny;
  return {
    points: gridPoints(nx, ny, L, W), nx, ny, need, uf, uniformity: u,
    lux: lumenMethodLux(count, lumens, area, uf), capped: count < need,
    patchy: !gridSpaced(nx, ny, L, W, spacing) || u < MIN_UNIFORMITY,
  };
}

// Band along the walls left out of the uniformity check (0.5 m, less in a narrow room).
export const workBorder = (length, width) => Math.min(0.5, Math.min(length, width) / 4);

// Gaussian beam: intensity halves at half the beam angle.
const halfAngle = (beamDeg) => (beamDeg * Math.PI) / 360;
const fluxFactors = new Map();
function fluxFactor(beamDeg) {
  if (!fluxFactors.has(beamDeg)) {
    const h = halfAngle(beamDeg), steps = 600, dt = Math.PI / 2 / steps;
    let sum = 0;
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) * dt;
      sum += 2 * Math.PI * Math.sin(t) * Math.exp(-Math.LN2 * (t / h) ** 2) * dt;
    }
    fluxFactors.set(beamDeg, sum);
  }
  return fluxFactors.get(beamDeg);
}

export function peakCandela(lumens, beamDeg) {
  return lumens / fluxFactor(beamDeg);
}

export function intensityAt(lumens, beamDeg, thetaRad) {
  return peakCandela(lumens, beamDeg) * Math.exp(-Math.LN2 * (thetaRad / halfAngle(beamDeg)) ** 2);
}

// Illuminance at (px, py, pz) from a downward-facing fitting at height mountZ.
export function directLux(f, px, py, pz, mountZ) {
  const dz = mountZ - pz;
  if (dz <= 0) return 0;
  const dx = px - f.x, dy = py - f.y;
  const d2 = dx * dx + dy * dy + dz * dz;
  const cos = dz / Math.sqrt(d2);
  return (intensityAt(f.lm, f.beam, Math.acos(cos)) * cos) / d2;
}

// Point calculation sets the pattern; the lumen method sets the level.
// `border`: band along the walls left out of min and uniformity (the average covers the whole floor).
export function illuminanceGrid(room, fixtures, coveLumens = 0, { border = 0 } = {}) {
  const { length: L, width: W, height: H, plane } = room;
  const area = L * W;
  const cell = Math.max(0.1, Math.max(L, W) / 120);
  const nx = Math.max(1, Math.round(L / cell));
  const ny = Math.max(1, Math.round(W / cell));
  const dz = Math.max(0.1, H - plane);
  const src = fixtures.map((f) => ({
    x: f.x, y: f.y, i0: peakCandela(f.lm, f.beam), k: Math.LN2 / halfAngle(f.beam) ** 2,
  }));
  const direct = new Float32Array(nx * ny);
  let directSum = 0;
  for (let j = 0; j < ny; j++) {
    const py = ((j + 0.5) * W) / ny;
    for (let i = 0; i < nx; i++) {
      const px = ((i + 0.5) * L) / nx;
      let e = 0;
      for (const s of src) {
        const dx = px - s.x, dy = py - s.y;
        const d2 = dx * dx + dy * dy + dz * dz;
        const cos = dz / Math.sqrt(d2);
        const t = Math.acos(cos);
        e += (s.i0 * Math.exp(-s.k * t * t) * cos) / d2;
      }
      direct[j * nx + i] = e;
      directSum += e;
    }
  }
  const directMean = directSum / direct.length;
  const lumenAvg = (fixtures.reduce((sum, f) => sum + f.lm, 0) * roomUF(L, W, dz) * MF) / area;
  const coveAvg = (coveLumens * COVE_UF * MF) / area;
  const values = new Float32Array(nx * ny);
  let min = Infinity, max = 0, sum = 0, inSum = 0, inN = 0;
  const inside = (i, j) => {
    const px = ((i + 0.5) * L) / nx, py = ((j + 0.5) * W) / ny;
    return px >= border && px <= L - border && py >= border && py <= W - border;
  };
  const anyInside = border > 0 && inside(Math.floor(nx / 2), Math.floor(ny / 2));
  for (let n = 0; n < values.length; n++) {
    const shaped = directMean > 0 ? (DIRECT_SHARE * direct[n]) / directMean + (1 - DIRECT_SHARE) : 0;
    const v = lumenAvg * shaped + coveAvg;
    values[n] = v;
    sum += v;
    if (v > max) max = v;
    if (anyInside && !inside(n % nx, Math.floor(n / nx))) continue;
    if (v < min) min = v;
    inSum += v; inN++;
  }
  const avg = sum / values.length;
  const inAvg = inN ? inSum / inN : 0;
  return { nx, ny, values, avg, min, max, uniformity: inAvg > 0 ? min / inAvg : 0 };
}

// Merge many fittings into ≤ max lights for real-time 3D (lumens conserved).
export function clusterLights(lights, room, max = 12) {
  if (lights.length <= max) return lights;
  const kx = Math.min(max, Math.max(1, Math.ceil(Math.sqrt((max * room.length) / room.width))));
  const ky = Math.max(1, Math.floor(max / kx));
  const buckets = new Map();
  for (const l of lights) {
    const i = Math.min(kx - 1, Math.floor((l.x / room.length) * kx));
    const j = Math.min(ky - 1, Math.floor((l.y / room.width) * ky));
    const b = buckets.get(`${i},${j}`) || { x: 0, y: 0, lm: 0, n: 0, beam: 0 };
    b.x += l.x; b.y += l.y; b.lm += l.lm; b.n++; b.beam = Math.max(b.beam, l.beam);
    buckets.set(`${i},${j}`, b);
  }
  return [...buckets.values()].map((b) => ({
    x: b.x / b.n, y: b.y / b.n, lm: b.lm, beam: Math.min(120, b.beam + (b.n > 1 ? 30 : 0)),
  }));
}

// Track heads → ≤ max light sources, merging neighbours along the track that share `key`
// (same product and beam, so one IES profile still describes them). `n` = emitters per item.
export function groupAlong(items, max = 8) {
  const kinds = new Map();
  for (const it of items) {
    if (!kinds.has(it.key)) kinds.set(it.key, []);
    kinds.get(it.key).push(it);
  }
  // More kinds than the budget: the largest kinds get a light each, the rest glow but cast none.
  const lists = [...kinds.values()].map((l) => l.sort((a, b) => a.x - b.x))
    .sort((a, b) => b.length - a.length).slice(0, max);
  let left = max;
  return lists.flatMap((list, i) => {
    const share = i === lists.length - 1 ? left : Math.max(1, Math.round((max * list.length) / items.length));
    const k = Math.min(list.length, Math.max(1, Math.min(share, left - (lists.length - 1 - i))));
    left -= k;
    return Array.from({ length: k }, (_, j) => {
      const part = list.slice(Math.floor((j * list.length) / k), Math.floor(((j + 1) * list.length) / k));
      return {
        key: part[0].key, items: part, n: part.reduce((s, h) => s + h.n, 0),
        x: part.reduce((s, h) => s + h.x, 0) / part.length, y: part.reduce((s, h) => s + h.y, 0) / part.length,
      };
    });
  });
}

// Approximate colour of a black body (Tanner Helland's fit).
export function kelvinToRgb(kelvin) {
  const t = kelvin / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * (t - 60) ** -0.1332047592;
    g = 288.1221695283 * (t - 60) ** -0.0755148492;
    b = 255;
  }
  const c = (v) => Math.max(0, Math.min(255, v)) / 255;
  return [c(r), c(g), c(b)];
}
