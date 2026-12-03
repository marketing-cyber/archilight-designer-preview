// Room presets: design light level (maintained average lux) on the working plane (`plane`, m).
// Sources:
// - Homes: AS/NZS 1680 residential guidance as quoted in the E3 "Energy efficient lighting and
//   design" retailer guide, Table 6 (maintained lux): living / dining 80, kitchen 160 (a
//   workbench needs 240, which is task light), bedroom 80.
// - Office: AS/NZS 1680.2.2, general office tasks 320 lx at desk height.
// - Restaurant / café: AS/NZS 1680.2.1, dining rooms and canteens 160 lx (less is fine for
//   evening ambience).
// - Corridor: AS/NZS 1680.1 Table 3.1 and AS/NZS 1680.2.1 Table D1 give 40 lx minimum for
//   corridors. Design choice: we design to 80 lx for a comfortable showroom look and even light
//   along a long corridor. Uncertain, confirm with the client.
// - Retail: no AS/NZS 1680 part covers shops. NCC Table J7D3 uses 160 lx as the base level and
//   EN 12464-1 gives 300 lx for sales areas, display lighting on top. Design value, uncertain.
// `std` = the standard's figure, `lux` = what the planner designs to; `stdWord` names `std` in
// the customer's light line where the two differ.
export const ROOMS = {
  living: { label: 'Living room', name: 'a living room', sector: 'residential', lux: 80, std: 80, source: 'E3 Table 6 (AS/NZS 1680): living / dining 80 lx', size: [5, 4, 2.6], plane: 0 },
  kitchen: { label: 'Kitchen', name: 'a kitchen', sector: 'residential', lux: 160, std: 160, source: 'E3 Table 6 (AS/NZS 1680): kitchen 160 lx, workbench 240 lx needs task light', size: [4, 3.5, 2.6], plane: 0 },
  bedroom: { label: 'Bedroom', name: 'a bedroom', sector: 'residential', lux: 80, std: 80, source: 'E3 Table 6 (AS/NZS 1680): bedroom 80 lx', size: [4, 3.6, 2.6], plane: 0 },
  dining: { label: 'Dining', name: 'a dining room', sector: 'residential', lux: 80, std: 80, source: 'E3 Table 6 (AS/NZS 1680): living / dining 80 lx', size: [4, 3.5, 2.6], plane: 0 },
  office: { label: 'Office', name: 'an office', sector: 'commercial', lux: 320, std: 320, source: 'AS/NZS 1680.2.2: general office tasks 320 lx', size: [8, 6, 2.8], plane: 0.75 },
  retail: { label: 'Retail', name: 'a shop', sector: 'commercial', lux: 300, std: 160, stdWord: 'base level', source: 'No AS/NZS 1680 part for shops; NCC Table J7D3 base 160 lx, EN 12464-1 sales area 300 lx (design value, uncertain)', size: [10, 7, 3.2], plane: 0.75 },
  hospitality: { label: 'Restaurant / café', name: 'a restaurant', sector: 'commercial', lux: 160, std: 160, source: 'AS/NZS 1680.2.1: dining rooms, canteens 160 lx', size: [10, 8, 3], plane: 0.75 },
  corridor: { label: 'Corridor', name: 'a corridor', sector: 'commercial', lux: 80, std: 40, stdWord: 'minimum', source: 'AS/NZS 1680.1 Table 3.1 / 1680.2.1 Table D1: corridors 40 lx minimum; designed to 80 lx (design choice, uncertain)', size: [12, 1.8, 2.7], plane: 0 },
};

export const MOODS = {
  warm: { label: 'Extra warm white', cct: 2700 },
  soft: { label: 'Warm white', cct: 3000 },
  bright: { label: 'Cool white', cct: 4000 },
};

export const LIMITS = { side: [1, 30], height: [2.2, 6] };

const fit = (v, [lo, hi], fallback) => {
  const n = Number.isFinite(v) ? v : fallback;
  return Math.round(Math.min(hi, Math.max(lo, n)) * 100) / 100;
};

export function clampSize(size) {
  return {
    length: fit(Number(size.length), LIMITS.side, 5),
    width: fit(Number(size.width), LIMITS.side, 4),
    height: fit(Number(size.height), LIMITS.height, 2.6),
  };
}
