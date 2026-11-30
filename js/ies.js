// IES (LM-63) photometry: parse a file, reduce it to a round beam profile, and look up the
// profile for a product and beam. Pure — no DOM, no three.js.
import { IES } from './ies-data.js';

// Absolute candela, multiplier and ballast factor applied; avg = mean over horizontal planes.
export function parseIES(text) {
  const at = text.search(/TILT\s*=/);
  if (at < 0) throw new Error('no TILT line');
  const lines = text.slice(at).split(/\r?\n/);
  const tilt = lines[0].split('=')[1].trim().toUpperCase();
  let nums = lines.slice(1).join(' ').trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (tilt === 'INCLUDE') nums = nums.slice(2 + 2 * nums[1]);
  const [lamps, lmPerLamp, mult, nV, nH] = nums;
  const ballast = nums[10], watts = nums[12];
  let k = 13;
  const v = nums.slice(k, (k += nV));
  const h = nums.slice(k, (k += nH));
  const cd = [];
  for (let j = 0; j < nH; j++) cd.push(nums.slice(k, (k += nV)).map((c) => c * mult * ballast));
  if (cd.some((row) => row.length !== nV || row.some((c) => !Number.isFinite(c)))) throw new Error('short candela table');
  const avg = v.map((_, a) => cd.reduce((s, row) => s + row[a], 0) / nH);
  return { lumens: lamps * lmPerLamp, watts, v, h, cd, avg };
}

// Candela of `row` at `deg` (linear between the file's vertical angles; 0 past the last).
function cdAt(v, row, deg) {
  if (deg <= v[0]) return row[0];
  for (let i = 1; i < v.length; i++) {
    if (deg <= v[i]) {
      const t = (deg - v[i - 1]) / (v[i] - v[i - 1]);
      return row[i - 1] + t * (row[i] - row[i - 1]);
    }
  }
  return 0;
}

// Full angle where the curve first drops below `f` × peak.
function edge(curve, f, peak) {
  for (let a = 1; a < curve.length; a++) {
    if (curve[a] < f * peak) return 2 * (a - 1 + (curve[a - 1] - f * peak) / (curve[a - 1] - curve[a]));
  }
  return 180;
}

export function profileOf(p) {
  const curve = Array.from({ length: 91 }, (_, a) => Math.round(cdAt(p.v, p.avg, a) * 10) / 10);
  const peak = Math.max(...curve);
  const beam = edge(curve, 0.5, peak), field = edge(curve, 0.1, peak);
  // Round when, inside the beam (≤ beam/2, where the light that shapes the pool is), every
  // horizontal plane's candela is within ±30 % of the average AND each plane's own beam angle is
  // within ±35 %, at both the beam and the field edge (lab files of round spots reach ±29 % at the steep beam edge and ±25 % in beam angle; a linear head or a 3× plane fails).
  const symmetric = p.cd.every((row) => {
    const r = Array.from({ length: 91 }, (_, a) => cdAt(p.v, row, a));
    const pk = Math.max(...r);
    if (Math.abs(edge(r, 0.5, pk) - beam) > 0.35 * beam) return false;
    if (Math.abs(edge(r, 0.1, pk) - field) > 0.35 * field) return false; // outer coverage too
    for (let a = 0; a <= beam / 2; a++) if (Math.abs(r[a] - curve[a]) > 0.3 * curve[a]) return false;
    return true;
  });
  return { peak, beam, field, symmetric, curve };
}

// The profile used for this product at this listing beam, or null when it has no IES file.
export function iesFor(handle, beam) {
  return IES[handle]?.beams[beam] || null;
}
