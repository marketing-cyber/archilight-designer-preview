// The room's interior: shell (oak floor, plaster walls with thickness, skirting, window, art),
// furniture in a warm-minimal palette (oak, walnut, travertine, bouclé, linen) and soft contact
// shadows. Textures are drawn on canvases at run time: no image files, no canvas filters (Safari).
// Plan → world: x − L/2, height, y − W/2 (the back wall y = 0 is at world z = −W/2).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const BASE = {
  plaster: '#ece6db', cut: '#3b3733', slab: '#2c2926', skirting: '#e6dfd2',
  oak: '#b48c63', walnut: '#6d4c35', travertine: '#d8cbb3', boucle: '#ddd4c6', linen: '#eeeae3',
  clay: '#b9a58a', olive: '#8c8a76', metal: '#2a2928', greige: '#cfc7b8', sage: '#a3a891', stone: '#cdbfaa',
};
export const PALETTE = { ...BASE };

// Each room has its own interior style: floor, wall colours (with an accent on the back wall),
// and furniture finishes. `useStyle(room)` before building.
export const STYLES = {
  living: {
    name: 'Limestone salon', floor: { type: 'planks', color: '#c9ad8b', plank: 0.24 }, accent: '#e9dfce',
    palette: { plaster: '#f0eae0', walnut: '#644536', oak: '#b18b68', boucle: '#ede5d9', clay: '#ae6040', olive: '#77795b' },
  },
  kitchen: {
    name: 'Smoked oak and quartzite', floor: { type: 'tiles', color: '#c5bbae', grout: '#a39b8e', size: 1.2 },
    palette: { plaster: '#e6e1db', oak: '#77533a', walnut: '#493327', travertine: '#f1e8da', greige: '#45423d', stone: '#ada491' },
  },
  bedroom: {
    name: 'Tea garden', floor: { type: 'planks', color: '#ceb18f', plank: 0.2 }, accent: '#a0aa96',
    palette: { plaster: '#ece8dd', oak: '#be986c', boucle: '#ede6d7', clay: '#78836a', olive: '#394c43', stone: '#c7b79d', walnut: '#67513d' },
  },
  dining: {
    name: 'Oxblood and walnut', floor: { type: 'herringbone', color: '#b18b67' }, accent: '#915a4d',
    palette: { plaster: '#e7dbcb', walnut: '#603e30', oak: '#744a33', olive: '#777556', boucle: '#d9c6aa', clay: '#e7d5ba' },
  },
  office: {
    name: 'Design studio', floor: { type: 'carpet', color: '#9b9e98' }, accent: '#77908b',
    palette: { plaster: '#ebece6', oak: '#dbc39d', walnut: '#365354', olive: '#406260', clay: '#c77446' },
  },
  retail: {
    name: 'Ceramic gallery', floor: { type: 'concrete', color: '#c8c4bb' }, accent: '#e7ddcf',
    palette: { plaster: '#f3efe8', travertine: '#e9dbca', oak: '#c2a37c', walnut: '#453733', clay: '#a14f30', olive: '#45473e' },
  },
  hospitality: {
    name: 'Brass and laurel', floor: { type: 'herringbone', color: '#946b4d' }, accent: '#476159',
    palette: { plaster: '#d2be9f', oak: '#925a39', walnut: '#543527', olive: '#54654f', clay: '#b0623e', travertine: '#e6d0ad' },
  },
  corridor: {
    name: 'Bronze threshold', floor: { type: 'tiles', color: '#bdb2a1', grout: '#918471', size: 1.2 }, accent: '#c7b499',
    palette: { plaster: '#ded6c9', walnut: '#614333', boucle: '#556160', clay: '#ae7648' },
  },
};
let style = STYLES.living;
export function useStyle(room) {
  style = STYLES[room] || STYLES.living;
  Object.assign(PALETTE, BASE, style.palette || {});
  return style;
}

// ---- Deterministic noise and canvas textures ----------------------------------------------------

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const texCache = new Map();
const TEX_SCALE = typeof window !== 'undefined' && window.matchMedia && !window.matchMedia('(max-width: 760px)').matches ? 2 : 1;
function canvasTexture(key, size, draw, { repeat = true, color = true } = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  // Drawn at twice the pixels on a large screen (same picture, sharper close up); phones keep 1x to
  // save memory. The drawing code always sees the nominal size.
  const k = TEX_SCALE;
  c.width = size[0] * k; c.height = size[1] * k;
  const g = c.getContext('2d');
  g.scale(k, k);
  draw(g, size[0], size[1]);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16; // three.js caps this to what the GPU supports: floors stay sharp at a low angle
  texCache.set(key, t);
  return t;
}

const shade = (hex, f) => {
  const c = new THREE.Color(hex);
  return `#${c.multiplyScalar(f).getHexString()}`;
};

// Speckle multiplied over a material colour (values near white keep the colour).
// A soft, low-contrast mottle (plaster, fabric, stone): a few faint blurred blobs, not hard pixel
// dots, which read as dirt specks on screen. `amount` and `count` keep their old meaning loosely.
function speckle(g, w, h, seed, amount, count) {
  const r = rng(seed);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  const n = Math.round(count / 40), a = amount / 255;
  for (let i = 0; i < n; i++) {
    const cx = r() * w, cy = r() * h, rad = 6 + r() * 22;
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
    grd.addColorStop(0, `rgba(0,0,0,${(0.08 + r() * 0.12) * a})`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    // Drawn on every side too, so the texture still tiles without a seam.
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      if (cx + dx < -rad || cx + dx > w + rad || cy + dy < -rad || cy + dy > h + rad) continue;
      g.fillRect(cx + dx - rad, cy + dy - rad, 2 * rad, 2 * rad);
    }
  }
}

// Floors: one texture covers 2.4 m (512 px). Planks run along x; herringbone, tiles, polished
// concrete and carpet for the other styles.
function woodLines(g, r, x, y, len, row, vertical = false) {
  for (let k = 0; k < 22; k++) {
    const o = r() * row;
    g.strokeStyle = `rgba(60,38,20,${0.025 + r() * 0.06})`;
    g.lineWidth = 0.6 + r() * 1.1;
    g.beginPath();
    if (vertical) { g.moveTo(x + o, y); g.bezierCurveTo(x + o + (r() - 0.5) * 5, y + len * 0.3, x + o + (r() - 0.5) * 5, y + len * 0.7, x + o, y + len); }
    else { g.moveTo(x, y + o); g.bezierCurveTo(x + len * 0.3, y + o + (r() - 0.5) * 5, x + len * 0.7, y + o + (r() - 0.5) * 5, x + len, y + o); }
    g.stroke();
  }
}

export function floorTexture(f = { type: 'planks', color: BASE.oak, plank: 0.18 }) {
  return canvasTexture(`floor-${JSON.stringify(f)}`, [512, 512], (g, w, h) => {
    const r = rng(7);
    const px = w / 2.4;
    if (f.type === 'planks') {
      const row = f.plank * px;
      g.fillStyle = f.color;
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += row) {
        let x = -r() * px;
        while (x < w) {
          const len = (0.9 + r() * 1.1) * px;
          g.fillStyle = shade(f.color, 0.82 + r() * 0.31);
          g.fillRect(x, y, len, row);
          woodLines(g, r, x, y, len, row);
          g.fillStyle = 'rgba(40,25,15,0.45)';
          g.fillRect(x, y, 0.8, row);
          x += len;
        }
        g.fillStyle = 'rgba(40,25,15,0.35)';
        g.fillRect(0, y, w, 0.75);
      }
    } else if (f.type === 'herringbone') {
      // Staircases of an L × B plank pair, repeated every (L, −L): an exact herringbone tiling.
      g.fillStyle = f.color;
      g.fillRect(0, 0, w, h);
      const B = w / 20, L = 5 * B; // 0.12 × 0.6 m planks; the pattern repeats every 10 B, so it tiles seamlessly
      const plank = (x, y, pw, ph, vertical) => {
        g.fillStyle = shade(f.color, 0.85 + r() * 0.25);
        g.fillRect(x, y, pw, ph);
        woodLines(g, r, x, y, vertical ? ph : pw, vertical ? pw : ph, vertical);
        g.strokeStyle = 'rgba(35,20,10,0.4)';
        g.lineWidth = 0.55;
        g.strokeRect(x + 0.5, y + 0.5, pw - 1, ph - 1);
      };
      for (let m = -12; m <= 12; m++) {
        for (let k = -60; k <= 60; k++) {
          const ox = m * L + k * B, oy = -m * L + k * B;
          if (ox > w + L || oy > h + L || ox < -2 * L || oy < -2 * L) continue;
          plank(ox, oy, L, B, false);
          plank(ox, oy + B, B, L, true);
        }
      }
    } else if (f.type === 'tiles') {
      const t = f.size * px;
      g.fillStyle = f.grout;
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += t) {
        for (let x = 0; x < w; x += t) {
          g.fillStyle = shade(f.color, 0.92 + r() * 0.14);
          g.fillRect(x + 0.6, y + 0.6, t - 1.2, t - 1.2);
          for (let k = 0; k < 30; k++) {
            g.fillStyle = `rgba(0,0,0,${r() * 0.05})`;
            g.fillRect(x + r() * t, y + r() * t, 2 + r() * 6, 2 + r() * 6);
          }
        }
      }
    } else {
      // Polished concrete and carpet: a base colour with clouds and fine speckle.
      g.fillStyle = f.color;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        const cx = r() * w, cy = r() * h;
        const radius = 38 + r() * 91;
        const grd = g.createRadialGradient(cx, cy, 0, cx, cy, radius);
        const dark = r() > 0.5;
        grd.addColorStop(0, `rgba(${dark ? '0,0,0' : '255,255,255'},${0.012 + r() * 0.021})`);
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd;
        for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
          if (cx + dx < -radius || cx + dx > w + radius || cy + dy < -radius || cy + dy > h + radius) continue;
          g.save();
          g.translate(dx, dy);
          g.fillRect(cx - radius, cy - radius, 2 * radius, 2 * radius);
          g.restore();
        }
      }
      const n = f.type === 'carpet' ? 60000 : 9000;
      for (let i = 0; i < n; i++) {
        const v = r() > 0.5 ? 255 : 0;
        g.fillStyle = `rgba(${v},${v},${v},${f.type === 'carpet' ? 0.03 : 0.018})`;
        g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
      }
    }
  });
}
export const oakFloor = () => floorTexture();

export const plaster = () => canvasTexture('plaster', [512, 512], (g, w, h) => {
  speckle(g, w, h, 11, 21, 16000);
  const r = rng(12);
  for (let i = 0; i < 40; i++) {
    // Same centre for both circles: different centres draw cone-shaped wedges (visible triangles).
    const x = r() * w, y = r() * h;
    const grd = g.createRadialGradient(x, y, 0, x, y, 40 + r() * 80);
    grd.addColorStop(0, 'rgba(50,39,22,0.067)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  }
});

export const fabric = () => canvasTexture('fabric', [256, 256], (g, w, h) => speckle(g, w, h, 21, 40, 7000));

export const travertine = () => canvasTexture('travertine', [512, 512], (g, w, h) => {
  speckle(g, w, h, 31, 18, 4000);
  const r = rng(32);
  for (let i = 0; i < 70; i++) {
    const y = r() * h;
    g.strokeStyle = `rgba(120,95,65,${0.05 + r() * 0.1})`;
    g.lineWidth = 0.5 + r() * 2.5;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 10, w * 0.6, y + (r() - 0.5) * 10, w, y + (r() - 0.5) * 8);
    g.stroke();
  }
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(110,85,55,${0.1 + r() * 0.15})`;
    g.beginPath();
    g.ellipse(r() * w, r() * h, 1 + r() * 4, 0.5 + r(), 0, 0, Math.PI * 2);
    g.fill();
  }
});

export const woodGrain = (key, base) => canvasTexture(`grain-${key}-${base}`, [512, 512], (g, w, h) => {
  const r = rng(key.length * 97);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 140; i++) {
    const y = r() * h;
    g.strokeStyle = `rgba(40,25,15,${0.025 + r() * 0.06})`;
    g.lineWidth = 0.5 + r() * 2;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(w * 0.33, y + (r() - 0.5) * 14, w * 0.66, y + (r() - 0.5) * 14, w, y + (r() - 0.5) * 10);
    g.stroke();
  }
});

// Low-contrast bands in the weave. A single motif spans the whole rug, including the runner.
export const rugTexture = () => canvasTexture('rug-' + style.name, [384, 384], (g, w, h) => {
  speckle(g, w, h, 41, 48, 26000);
  const r = rng(49);
  for (let y = 0; y < h; y += 2) {
    g.fillStyle = 'rgba(74,56,33,' + r() * 0.13 + ')';
    g.fillRect(0, y, w, 1);
  }
  if (style === STYLES.living) {
    for (let i = 0; i < 13; i++) {
      g.strokeStyle = i % 4 ? '#aa917342' : '#7d725d85';
      g.lineWidth = i % 4 ? 3 : 6;
      g.beginPath();
      g.moveTo(-5, 45 + i * 14);
      g.bezierCurveTo(210, 30 + i * 12, 70, 430 + i * 15, 405, 122 + i * 17);
      g.stroke();
    }
  } else {
    for (const y of [18, 28, h - 28, h - 18]) {
      g.fillStyle = '#795a38a0';
      g.fillRect(0, y, w, 5);
    }
  }
}, { repeat: false });

export const curtainTexture = () => canvasTexture('curtain', [256, 64], (g, w, h) => {
  for (let x = 0; x < w; x++) {
    const v = Math.round(225 + 30 * Math.sin((x / w) * Math.PI * 10));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, 0, 1, h);
  }
});

// Room-specific cut-paper compositions, with a fibrous ground and dry-brushed overprint.
export function artTexture(seed) {
  return canvasTexture('art-' + style.name + seed, [512, 320], (g, w, h) => {
    const { clay, olive, walnut } = PALETTE;
    const r = rng(seed + 5);
    const oval = (x, y, rx, ry, angle, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
      g.fill();
    };
    g.fillStyle = '#e7d9c2';
    g.fillRect(0, 0, w, h);
    if (style === STYLES.bedroom || style === STYLES.hospitality) {
      oval(338, 93, 54, 54, 0, style === STYLES.bedroom ? '#af6641' : '#d69551');
      for (const [i, ink] of [olive, '#786750', '#253633'].entries()) {
        g.fillStyle = ink;
        g.beginPath();
        g.moveTo(0, h);
        for (let x = 0; x <= w; x++) g.lineTo(x, 144 + i * 52 + 41 * Math.sin(x / 103 + i * 3 + seed) + r() * 6);
        g.lineTo(w, h);
        g.fill();
      }
    } else if (style === STYLES.dining) {
      g.fillStyle = '#b75e3d';
      g.fillRect(0, h * 0.64, w, h * 0.36);
      oval(164, 110, 76, 99, 0, '#b19a76');
      for (let i = 0; i < 38; i++) {
        g.strokeStyle = '#28252176';
        g.lineWidth = 1 + r() * 3;
        g.beginPath();
        g.moveTo(240 + 2 * i, 334);
        g.bezierCurveTo(73 + i, 84 + i * 2, 390, -110 + i * 3, 448 + 2 * i, 90);
        g.stroke();
      }
    } else if (style === STYLES.office || style === STYLES.corridor) {
      g.fillStyle = walnut;
      g.fillRect(55, 0, 135, 265);
      oval(255, 248, 161, 106, -0.56, olive);
      oval(357, 94, 70, 70, 0, clay);
    } else {
      oval(115, 303, 187, 111, -0.47, clay);
      oval(337, 64, 107, 173, 0.37, '#ae9676');
      oval(336, 203, 66, 168, 0.87, '#252a26');
      for (let i = 0; i < 20; i++) {
        g.strokeStyle = '#f8f2e3b0';
        g.lineWidth = r() * 3;
        g.beginPath();
        g.moveTo(120 + r() * 17, -5);
        g.bezierCurveTo(350, 90, 65, 160, 295 + i * 2, 325);
        g.stroke();
      }
    }
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = r() > 0.5 ? '#fff3dc12' : '#2b21170b';
      g.fillRect(r() * w, r() * h, 1 + r() * 7, 1);
    }
  }, { repeat: false });
}

// Grain runs vertically on full-height veneer. The narrow V grooves live in the
// finish so a wall track can sit flush anywhere along a panel.
function veneer(color, reeded) {
  return canvasTexture('veneer-' + color + reeded, [256, 384], (g, w, h) => {
    const r = rng(78);
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) {
      const x = r() * w;
      g.strokeStyle = r() < 0.5 ? '#2b100d17' : '#ffdcaf0f';
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x - 5, h / 3, x + 8, h * 0.72, x, h);
      g.stroke();
    }
    const pitch = reeded ? 16 : w;
    for (let x = 0; x < w; x += pitch) {
      const bevel = g.createLinearGradient(x, 0, x + pitch, 0);
      bevel.addColorStop(0, '#21160fbb');
      bevel.addColorStop(reeded ? 0.22 : 0.012, '#fff1d728');
      bevel.addColorStop(0.51, '#fff1d700');
      bevel.addColorStop(1, reeded ? '#20110287' : '#20110219');
      g.fillStyle = bevel;
      g.fillRect(x, 0, pitch, h);
    }
  });
}

function wallFinish(g, face, len, H, features) {
  const panel = (x, width, height, color, reeded = false) => {
    const plane = new THREE.PlaneGeometry(width, height, 18, 12);
    const geo = shadeEdges(plane, width, height);
    const uv = geo.attributes.uv;
    const repeats = reeded ? width / 0.77 : Math.max(1, Math.round(width / 0.62));
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * repeats);
    const m = new THREE.Mesh(geo, std('#ffffff', { map: veneer(color, reeded), vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    m.position.set(x, height / 2, 0.0003);
    g.add(m);
  };
  if (style === STYLES.corridor) {
    for (const ft of features.filter(f => f.face === face && f.kind === 'door')) {
      const x = (ft.along - len / 2) * (face === 's' ? -1 : 1);
      panel(x, Math.min(1.32, len - 0.02), H, PALETTE.walnut, true);
    }
  }
  if (face !== 'n' || len < 2.8) return;
  if (style === STYLES.living) panel(len * 0.39, len * 0.22, H, PALETTE.oak, true);
  if (style === STYLES.bedroom) {
    for (const side of [-1, 1]) panel(side * len * 0.406, len * 0.188, H, PALETTE.oak);
  }
  if (style === STYLES.dining) {
    for (const side of [-1, 1]) panel(side * len * 0.395, len * 0.21, H, PALETTE.walnut, true);
  }
  if (style === STYLES.kitchen) panel(0, len, Math.min(2.2, H - 0.36), PALETTE.walnut);
  if (style === STYLES.hospitality) panel(0, len, 1.14, PALETTE.walnut, true);
}

// Alpha maps read the green channel, so shadow strength is drawn as grey on black.
const shadowTex = () => canvasTexture('shadow', [128, 128], (g, w, h) => {
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  grd.addColorStop(0, 'rgb(140,140,140)');
  grd.addColorStop(0.55, 'rgb(80,80,80)');
  grd.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
}, { repeat: false, color: false });

const edgeTex = () => canvasTexture('edge', [4, 64], (g, w, h) => {
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, 'rgb(80,80,80)');
  grd.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
}, { repeat: false, color: false });

const decal = (opacity) => new THREE.MeshBasicMaterial({
  color: 0x000000, alphaMap: null, transparent: true, opacity, depthWrite: false,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
});

export const backdrop = (top = '#2d2b28', bottom = '#121211') => canvasTexture(`backdrop-${top}-${bottom}`, [8, 256], (g, w, h) => {
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, top);
  grd.addColorStop(1, bottom);
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
}, { repeat: false });

// ---- Mesh helpers -------------------------------------------------------------------------------

const std = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...opts });
const M = {
  oak: () => std('#ffffff', { map: woodGrain('oak', PALETTE.oak), roughness: 0.6 }),
  walnut: () => std('#ffffff', { map: woodGrain('walnut', PALETTE.walnut), roughness: 0.55 }),
  travertine: () => std(PALETTE.travertine, { map: travertine(), roughness: 0.5 }),
  boucle: (c = PALETTE.boucle) => std(c, { map: fabric(), roughness: 1 }),
  linen: (c = PALETTE.linen) => std(c, { map: fabric(), roughness: 1 }),
  metal: () => std(PALETTE.metal, { roughness: 0.4, metalness: 0.5 }),
  paint: (c) => std(c, { roughness: 0.7 }),
};

function rbox(w, h, d, r, material, x = 0, y = 0, z = 0) {
  const rad = Math.max(0.002, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, rad >= 0.035 ? 2 : 1, rad), material);
  m.position.set(x, y, z);
  return m;
}
const box = (w, h, d, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  return m;
};
const cyl = (rt, rb, h, material, x = 0, y = 0, z = 0, seg = 32) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.position.set(x, y, z);
  return m;
};
const asTop = (m) => { m.userData.top = true; return m; };

function legs4(w, d, h, inset, material, r = 0.018) {
  return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => cyl(r, r * 0.8, h, material, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset), 10));
}

// Vertical flutes across a front face: `len` wide, centred at `at` (local), facing `normal` (±x or ±z).
function flutes(len, h, y0, at, normal, material) {
  const n = Math.max(4, Math.floor(len / 0.036));
  const ribs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.016, 0.016, h, 8), material, n);
  for (let i = 0; i < n; i++) {
    const t = -len / 2 + len * (i + 0.5) / n;
    ribs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(at.x + (normal.x ? 0 : t), y0 + h / 2, at.z + (normal.x ? t : 0)));
  }
  return ribs;
}

function bookStack(seed) {
  const r = rng(seed);
  const g = new THREE.Group();
  const colors = ['#c9b79c', '#8d8a7a', '#b07a5a', '#e5ded2', '#5f5a52'];
  let y = 0;
  for (let i = 0; i < 3; i++) {
    const t = 0.025 + r() * 0.015;
    const b = box(0.24 - i * 0.02, t, 0.17 - i * 0.01, M.paint(colors[Math.floor(r() * colors.length)]), (r() - 0.5) * 0.02, y + t / 2, 0);
    b.rotation.y = (r() - 0.5) * 0.3;
    g.add(b);
    y += t;
  }
  return g;
}

function vase(h, color) {
  const pts = [[0, 0], [0.05, 0], [0.07, h * 0.25], [0.075, h * 0.5], [0.045, h * 0.85], [0.035, h], [0.029, h], [0.029, h * 0.72], [0, h * 0.72]].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.Mesh(new THREE.LatheGeometry(pts, 28), std(color, { roughness: 0.85 }));
}

function plantModel(f, seed) {
  const g = new THREE.Group();
  const r = rng(seed);
  const potH = Math.min(0.45, f.h * 0.28);
  const potPts = [[0, 0], [0.17, 0], [0.21, potH * 0.85], [0.215, potH], [0.19, potH]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(potPts, 28), std(PALETTE.stone, { map: fabric(), roughness: 0.95 })));
  g.add(cyl(0.18, 0.18, 0.02, std('#3d3027', { roughness: 1 }), 0, potH - 0.03, 0));
  const trunkH = f.h * 0.55;
  const trunk = cyl(0.018, 0.026, trunkH, std('#6b5a48', { roughness: 0.9 }), 0, potH + trunkH / 2 - 0.05, 0, 8);
  g.add(trunk);
  // Tapered leaves follow each shoot, with a central fold to catch side light.
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, -0.029, 0.065, 0.016, 0, 0.078, 0.033, 0.029, 0.065, 0.016, 0, 0.155, 0,
  ], 3));
  leaf.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3]);
  leaf.computeVertexNormals();
  const leaves = new THREE.InstancedMesh(leaf, std('#ffffff', { roughness: 0.81, side: THREE.DoubleSide }), 12 * 16);
  const shoot = new THREE.Object3D();
  const bark = std('#6b5a48');
  const twig = new THREE.CylinderGeometry(0.002, 0.006, 1, 5);
  for (let c = 0; c < 12; c++) {
    const a = c * 2.4, rad = 0.13 + r() * 0.08;
    const base = new THREE.Vector3(0, potH + trunkH * (0.34 + c * 0.048), 0);
    const tip = new THREE.Vector3(Math.cos(a) * rad, Math.min(f.h - 0.13, base.y + 0.26 + r() * 0.19), Math.sin(a) * rad);
    const branch = new THREE.Mesh(twig, bark);
    branch.scale.y = tip.distanceTo(base);
    branch.position.copy(base).lerp(tip, 0.5);
    branch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(base).normalize());
    g.add(branch);
    for (let i = 0; i < 16; i++) {
      shoot.position.copy(base).lerp(tip, 0.24 + 0.05 * i);
      shoot.rotation.set(0.6 + r() * 1.35, a + i * 2.4, r() - 0.5, 'YXZ');
      shoot.scale.setScalar(0.54 + r() * 0.48);
      shoot.updateMatrix();
      leaves.setMatrixAt(c * 16 + i, shoot.matrix);
      leaves.setColorAt(c * 16 + i, new THREE.Color().setHSL(0.2 + r() * 0.055, 0.29, 0.075 + r() * 0.12));
    }
  }
  g.add(leaves);
  return g;
}

// Which way the piece's front faces, from the wall it stands against.
function frontOf(f, size) {
  if (f.kind === 'counter' || f.kind === 'bar') return new THREE.Vector3(0, 0, 1);
  if (f.x + f.w / 2 > size.length - 0.15) return new THREE.Vector3(-1, 0, 0);
  if (f.x - f.w / 2 < 0.15) return new THREE.Vector3(1, 0, 0);
  if (f.y + f.d / 2 > size.width - 0.15) return new THREE.Vector3(0, 0, -1);
  return new THREE.Vector3(0, 0, 1);
}

function cabinet(f, size, body, topMat, { legs = true, fluted = false, decor = false, seed = 1 } = {}) {
  const g = new THREE.Group();
  const legH = legs ? 0.12 : 0.06;
  if (legs) g.add(...legs4(f.w, f.d, legH, 0.06, M.metal(), 0.012));
  else g.add(box(f.w - 0.08, legH, f.d - 0.08, std(PALETTE.slab, { roughness: 0.9 }), 0, legH / 2, 0));
  const bodyH = f.h - legH - 0.03;
  g.add(rbox(f.w, bodyH, f.d, 0.02, body, 0, legH + bodyH / 2, 0));
  g.add(asTop(rbox(f.w + 0.02, 0.03, f.d + 0.02, 0.008, topMat, 0, f.h - 0.015, 0)));
  const front = frontOf(f, size);
  const len = front.x ? f.d : f.w;
  const at = new THREE.Vector3(front.x * (f.w / 2 + 0.004), 0, front.z * (f.d / 2 + 0.004));
  if (fluted) g.add(flutes(len - 0.06, bodyH - 0.04, legH + 0.02, at, front, body));
  else {
    // door / drawer seams
    const seams = Math.max(1, Math.round(len / 0.5));
    for (let i = 1; i < seams; i++) {
      const t = -len / 2 + (len * i) / seams;
      const s = box(front.x ? 0.004 : 0.006, bodyH - 0.04, front.x ? 0.006 : 0.004, std('#2a2420'), 0, legH + bodyH / 2, 0);
      if (front.x) s.position.set(at.x, s.position.y, t); else s.position.set(t, s.position.y, at.z);
      g.add(s);
    }
  }
  if (decor && len > 0.72) {
    const v = vase(0.279, '#d6cbb9');
    v.position.set(front.x ? 0 : len * 0.23, f.h, front.x ? -len * 0.23 : 0);
    g.add(v);
    const b = bookStack(seed);
    b.position.set(front.x ? 0 : -f.w * 0.12, f.h, front.x ? f.d * 0.12 : 0);
    g.add(b);
  }
  return g;
}

// Bend a rounded upholstered rail around the seat. Sample the long, straight
// spans too, so the middle of the arc doesn't flatten into a single chord.
function wrapBack(radius, angle, thick, height, mat, y, back = -1) {
  const geo = new THREE.PlaneGeometry(1, 1, 20, 12);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  const power = x => Math.sign(x) * Math.pow(Math.abs(x), 0.46);
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i) * 2 - 1, a = u * angle, b = -uv.getY(i) * Math.PI * 2;
    const end = Math.sqrt(Math.min(1, (1 - Math.abs(u)) * 9));
    const r = radius + thick / 2 * power(Math.cos(b)) * end;
    p.setXYZ(i, Math.sin(a) * r, height / 2 * power(Math.sin(b)) * end, -Math.cos(a) * r);
  }
  geo.computeVertexNormals();
  const rest = new THREE.Mesh(geo, mat);
  rest.rotation.y = back > 0 ? Math.PI : 0;
  rest.position.y = y;
  return rest;
}

function oval(w, d, h, mat, y) {
  const slab = cyl(0.5, 0.5, h, mat, 0, y, 0, 48);
  slab.scale.set(w, 1, d);
  return slab;
}

function cushion(w, h, d, mat, x, y, z, lean) {
  const m = rbox(w, h, d, d * 0.46, mat, x, y, z);
  const p = m.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w, v = p.getY(i) / h;
    p.setZ(i, p.getZ(i) * (1.34 - 1.42 * (u * u + v * v)));
    p.setY(i, p.getY(i) * (0.95 + 0.31 * u * u));
  }
  m.rotation.set(-0.21, lean, lean * 0.7);
  return m;
}

// A rippled length of cloth carried over a rounded edge, ending above the floor.
function throwOver(w, length, drop, color) {
  const geo = new THREE.PlaneGeometry(w, 1, 34, 24);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    const wave = 0.012 * Math.cos(u * 27 + v * 3) + 0.006 * Math.cos(u * 52 - v);
    const a = Math.min(1, Math.max(0, (v - 0.5) * 5)) * Math.PI / 2;
    const r = 0.058 + wave;
    const z = Math.min(0, v * 2 - 1) * length + Math.sin(a) * r;
    const y = Math.cos(a) * r - 0.058 - Math.max(0, (v - 0.7) / 0.3) * (drop - 0.058);
    p.setXYZ(i, p.getX(i), y, z);
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, std(color, { map: fabric(), side: THREE.DoubleSide, roughness: 1 }));
}

const brass = () => std('#d1a064', { metalness: 0.39, roughness: 0.36 });

function arrangement(y) {
  const g = new THREE.Group();
  g.position.y = y;
  const vessel = vase(0.249, PALETTE.walnut);
  vessel.scale.set(1.37, 1, 1.37);
  g.add(vessel);
  const green = M.paint(PALETTE.olive);
  const blade = new THREE.SphereGeometry(1, 7, 4);
  for (let i = -1; i <= 1; i++) {
    const stem = new THREE.Group();
    stem.position.y = 0.2;
    stem.rotation.z = i * 0.46;
    stem.rotation.x = i * 0.29;
    const l = 0.31 - 0.074 * i * i;
    stem.add(cyl(0.002, 0.004, l, M.walnut(), 0, l / 2, 0, 5));
    for (let j = 0; j < 5; j++) {
      const leaf = new THREE.Mesh(blade, green);
      leaf.scale.set(0.021, 0.064, 0.01);
      const s = j % 2 ? -1 : 1;
      leaf.position.set(0.037 * s, l - j * 0.035, 0);
      leaf.rotation.z = -s * 0.84;
      stem.add(leaf);
    }
    g.add(stem);
  }
  return g;
}

function lounge() {
  const g = new THREE.Group();
  const clay = M.boucle(PALETTE.clay);
  g.add(cyl(0.3, 0.31, 0.095, M.walnut(), 0, 0.048),
    cyl(0.403, 0.354, 0.24, clay, 0, 0.207),
    cyl(0.37, 0.387, 0.115, clay, 0, 0.376),
    wrapBack(0.351, 1.94, 0.164, 0.484, clay, 0.5));
  g.rotation.y = 2.2;
  return g;
}

function bench(f) {
  const g = new THREE.Group();
  const wood = M.walnut();
  if (f.kind === 'banquette') {
    g.add(box(f.w, 0.34, f.d - 0.065, wood, 0, 0.17));
    const leather = M.boucle(PALETTE.olive);
    const n = Math.round(f.w / 0.21);
    const rest = new THREE.InstancedMesh(new RoundedBoxGeometry(f.w / n, 0.74, 0.16, 1, 0.051), leather, n);
    for (let i = 0; i < n; i++) rest.setMatrixAt(i, new THREE.Matrix4().makeRotationX(-0.1)
      .setPosition(f.w * ((i + 0.5) / n - 0.5), 0.69, -0.217));
    g.add(rest, rbox(f.w, 0.123, 0.49, 0.048, leather, 0, 0.399, 0.087));
  } else {
    for (const sign of [-1, 1]) g.add(rbox(0.092, 0.32, 0.34, 0.029, wood, sign * f.w * 0.344, 0.16));
    g.add(rbox(f.w, 0.043, f.d, 0.018, wood, 0, 0.321),
      rbox(f.w - 0.045, 0.092, f.d - 0.02, 0.044, M.boucle(), 0, 0.384));
  }
  return g;
}

function seat(f, kind) {
  const g = new THREE.Group();
  const back = f.back || -1;
  const metal = M.metal();
  if (kind === 'stool') {
    const timber = M.walnut();
    for (const leg of legs4(f.w, f.d, 0.62, 0.083, timber, 0.021)) {
      leg.rotation.set(-leg.position.z * 0.78, 0, leg.position.x * 0.78);
      g.add(leg);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.178, 0.009, 6, 28), brass());
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.24;
    g.add(ring, cyl(0.188, 0.179, 0.04, timber, 0, 0.613),
      cyl(0.175, 0.181, 0.054, M.boucle(), 0, 0.653));
    return g;
  }
  if (kind === 'task-chair') {
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5;
      const arm = box(0.28, 0.03, 0.035, metal, Math.cos(a) * 0.14, 0.05, Math.sin(a) * 0.14);
      arm.rotation.y = -a;
      g.add(arm, cyl(0.024, 0.024, 0.042, metal, Math.cos(a) * 0.254, 0.021, Math.sin(a) * 0.254, 10));
    }
    g.add(cyl(0.022, 0.022, 0.38, metal, 0, 0.24, 0, 10));
    g.add(rbox(0.5, 0.08, 0.48, 0.035, M.boucle(PALETTE.olive), 0, 0.47, 0));
    g.add(box(0.087, 0.22, 0.022, metal, 0, 0.52, back * 0.229));
    g.add(rbox(0.46, 0.42, 0.06, 0.03, M.boucle(PALETTE.olive), 0, 0.76, back * 0.22));
    return g;
  }
  const wood = M.walnut(), leather = M.boucle(PALETTE.clay);
  for (const leg of legs4(f.w, f.d, 0.437, 0.078, wood, 0.019)) {
    leg.rotation.set(-leg.position.z * 0.62, 0, leg.position.x * 0.62);
    g.add(leg);
  }
  const radius = f.w / 2 - 0.023;
  g.add(oval(f.w, f.d, 0.04, wood, 0.431), oval(f.w - 0.023, f.d - 0.023, 0.044, leather, 0.47));
  for (const sign of [-1, 1]) g.add(cyl(0.014, 0.018, 0.26, wood,
    sign * radius * 0.71, 0.565, back * radius * 0.71, 10));
  g.add(wrapBack(radius, 1.58, 0.046, 0.17, style === STYLES.dining ? wood : leather, f.h - 0.085, back));
  return g;
}

function sofa(f) {
  const g = new THREE.Group(), fab = M.boucle();
  g.add(box(f.w - 0.22, 0.087, f.d - 0.2, M.walnut(), 0, 0.044));
  const section = f.w / 2;
  for (const side of [-1, 1]) {
    g.add(rbox(section - 0.004, 0.36, f.d, 0.112, fab, side * section / 2, 0.25),
      rbox(section - 0.13, 0.49, 0.285, 0.126, fab, side * (section - 0.124) / 2, 0.529, -0.329));
  }
  g.add(rbox(0.29, 0.53, f.d - 0.06, 0.133, fab, -section + 0.15, 0.385, -0.03),
    rbox(0.27, 0.5, 0.65, 0.122, fab, section - 0.14, 0.371, -0.147),
    cushion(0.46, 0.45, 0.18, M.linen(PALETTE.olive), -section + 0.51, 0.644, -0.047, 0.22),
    cushion(0.44, 0.38, 0.16, M.linen(PALETTE.clay), section - 0.49, 0.605, -0.046, -0.19),
    cushion(0.47, 0.26, 0.14, M.linen('#d5bc99'), -section + 0.68, 0.552, 0.096, -0.12));
  const drape = throwOver(0.43, 0.535, 0.361, '#a38a70');
  drape.position.set(section * 0.34, 0.451, 0.443);
  g.add(drape);
  return g;
}

function bed(f) {
  const g = new THREE.Group();
  const back = f.back || -1;
  const up = M.boucle(PALETTE.stone);
  g.add(rbox(f.w, 0.3, f.d, 0.05, up, 0, 0.15, 0));
  g.add(rbox(f.w - 0.06, 0.18, f.d - 0.14, 0.06, M.linen('#f4f1ec'), 0, 0.39, -back * 0.04));
  g.add(rbox(f.w + 0.03, 0.07, f.d * 0.68, 0.035, M.linen(PALETTE.linen), 0, 0.5, -back * f.d * 0.16));
  const drape = throwOver(0.53, f.w + 0.012, 0.43, PALETTE.clay);
  drape.rotation.y = Math.PI / 2;
  drape.position.set(f.w / 2 - 0.01, 0.561, 0.563);
  g.add(drape);
  const hw = Math.min(f.w + 1.32, f.x * 2 - 0.16);
  for (const s of [-1, 1]) {
    g.add(rbox(hw / 2 - 0.005, 1.06, 0.119, 0.05, up, s * hw / 4, 0.53, -f.d / 2 + 0.043),
      cushion(f.w * 0.447, 0.401, 0.18, M.linen('#f8f3e7'), s * f.w * 0.23, 0.693, -0.81, 0),
      cushion(f.w * 0.383, 0.307, 0.16, M.linen('#d9d1c3'), s * f.w * 0.21, 0.633, -0.625, s * -0.1));
  }
  const c = rbox(0.42, 0.32, 0.12, 0.05, M.linen(PALETTE.olive), 0, 0.63, -0.437);
  c.rotation.x = back * 0.25;
  g.add(c);
  return g;
}

// The same veined slab returns down both ends of the island.
function quartzite() {
  const map = canvasTexture('quartzite', [512, 384], (g, w, h) => {
    speckle(g, w, h, 39, 28, 17000);
    const r = rng(40);
    for (let k = 0; k < 14; k++) {
      const x = r() * w * 1.6;
      for (let j = 0; j < 9; j++) {
        g.beginPath();
        let wander = r() * 16;
        for (let y = -4; y <= h + 4; y += 3) {
          wander += r() * 6 - 3;
          g.lineTo(x - y * 0.85 + 13 * Math.cos(k + y / 19) + wander, y);
        }
        g.strokeStyle = j ? '#846e5410' : '#78655269';
        g.lineWidth = j ? 3 + r() * 9 : 1.7;
        g.stroke();
      }
    }
  });
  return std(PALETTE.travertine, { map, roughness: 0.32 });
}

function waterfall(f) {
  const g = new THREE.Group(), stone = quartzite(), timber = M.oak();
  const thickness = 0.068, h = f.h - thickness;
  g.add(asTop(box(f.w, thickness, f.d, stone, 0, h + thickness / 2)));
  for (const side of [-1, 1]) g.add(box(thickness, h, f.d, stone, side * (f.w - thickness) / 2, h / 2));
  const w = f.w - 2 * thickness;
  g.add(box(w, h - 0.079, f.d - 0.29, timber, 0, (h + 0.079) / 2, -0.127),
    box(w, 0.079, f.d - 0.39, M.walnut(), 0, 0.0395, -0.127),
    flutes(w - 0.04, h - 0.09, 0.08, { x: 0, z: f.d / 2 - 0.27 }, { z: 1 }, timber));
  const pots = arrangement(f.h);
  pots.position.x = f.w * 0.29;
  g.add(pots);
  return g;
}

function library(f) {
  const g = new THREE.Group(), oak = M.oak(), teal = M.walnut();
  const bays = Math.round(f.w / 1.31), pitch = f.w / bays, h = (f.h - 0.68) / 3;
  const books = new THREE.InstancedMesh(new THREE.BoxGeometry(), M.paint('#ffffff'), 8 * bays);
  const colors = ['#c8bba7', '#eddcc4', '#2b433c', PALETTE.clay, '#b6b8a2'];
  for (let i = 0; i < bays; i++) {
    const x = -f.w / 2 + (i + 0.5) * pitch;
    g.add(box(pitch - 0.009, 0.56, f.d, teal, x, 0.36),
      box(0.034, f.h - 0.66, 0.29, oak, x - pitch / 2 + 0.017, (f.h + 0.66) / 2, -0.025));
    for (let j = 0; j < 8; j++) {
      const height = Math.min(h * 0.82, 0.194 + (j * 13 + i) % 5 * 0.029);
      const id = i * 8 + j;
      books.setMatrixAt(id, new THREE.Matrix4().makeScale(0.043, height, 0.18)
        .setPosition(x + (i % 2 ? 0.09 : -0.44) + j * 0.046, 0.68 + (i % 3) * h + height / 2, 0.015));
      books.setColorAt(id, new THREE.Color(colors[id % colors.length]));
    }
    const pot = vase(0.25, colors[(i + 1) % 5]);
    pot.position.set(x + 0.17, 0.68 + ((i + 1) % 3) * h, 0);
    g.add(pot);
  }
  g.add(books, box(f.w - 0.08, 0.08, f.d - 0.06, M.metal(), 0, 0.04),
    box(0.034, f.h - 0.66, 0.29, oak, (f.w - 0.034) / 2, (f.h + 0.66) / 2, -0.025));
  for (let i = 0; i <= 3; i++) g.add(box(f.w, 0.04, f.d, oak, 0, 0.66 + i * h));
  return g;
}

function gallery(f) {
  const g = new THREE.Group(), stone = M.travertine();
  const n = f.w >= 6 ? 3 : 1, pitch = f.w / n, w = Math.min(pitch * 0.79, 2.56);
  // Recesses cut through the plaster facing, with a deep umber return and an oak sill.
  const panel = new THREE.Shape();
  panel.moveTo(-f.w / 2, 0);
  panel.lineTo(-f.w / 2, f.h);
  panel.lineTo(f.w / 2, f.h);
  panel.lineTo(f.w / 2, 0);
  panel.closePath();
  const r = Math.min(w * 0.5, f.h * 0.49), spring = f.h - 0.125 - r;
  for (let i = 0; i < n; i++) {
    const x = pitch * (i - (n - 1) / 2);
    const hole = new THREE.Path();
    hole.moveTo(x - r, 0.49);
    hole.lineTo(x + r, 0.49);
    hole.absarc(x, spring, r, 0, Math.PI, false);
    hole.closePath();
    panel.holes.push(hole);
    g.add(box(2 * r, 0.42, 0.38, M.oak(), x, 0.28),
      box(2 * r + 0.021, 0.046, 0.396, stone, x, 0.513));
    for (let j = -1; j <= 1; j++) {
      const pot = vase(f.h * [0.165, 0.332, 0.248][(j + 1 + i) % 3],
        [PALETTE.clay, '#ded3bb', '#34332d'][(j + 1 + 2 * i) % 3]);
      pot.scale.setScalar(Math.min(1, r * 1.9));
      pot.scale.x *= 1.95;
      pot.scale.z *= 1.95;
      pot.position.set(x + j * r * 0.51, 0.536, 0.027);
      g.add(pot);
    }
  }
  const surface = new THREE.Mesh(new THREE.ExtrudeGeometry(panel, { depth: 0.285, bevelEnabled: false, curveSegments: 20 }),
    std('#eee5d7', { map: plaster() }));
  const uv = surface.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / f.w + 0.5, uv.getY(i) / f.h);
  surface.position.z = -0.153;
  g.add(surface, box(f.w, f.h, 0.036, M.paint('#907660'), 0, f.h / 2, -0.175));
  return g;
}

function sculpture(f) {
  const g = new THREE.Group();
  g.add(box(f.w - 0.1, 0.075, f.d - 0.1, M.walnut(), 0, 0.0375));
  const mat = f.variant === 1 ? M.walnut() : M.travertine();
  g.add(asTop(rbox(f.w, f.h - 0.075, f.d, 0.018, mat, 0, (f.h + 0.075) / 2, 0)));
  if (f.variant === 4) {
    const bowl = new THREE.Mesh(new THREE.LatheGeometry([
      [0, 0], [0.12, 0], [0.245, 0.047], [0.315, 0.142], [0.3, 0.142], [0.21, 0.055], [0, 0.026],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 36), M.paint(PALETTE.clay));
    bowl.position.y = f.h;
    g.add(bowl);
  } else if (f.variant === 0 || f.variant === 2) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.094, 12, 42), M.paint(f.variant ? PALETTE.clay : '#34322f'));
    loop.scale.set(0.74, 1.14, 1);
    loop.rotation.z = f.variant ? 0.39 : -0.81;
    loop.position.set(0, f.h + (f.variant ? 0.454 : 0.397), 0);
    g.add(loop, box(0.43, 0.047, 0.24, M.walnut(), 0, f.h + 0.024));
  } else {
    for (let i = -1; i <= 1; i++) {
      const pot = vase([0.276, 0.596, 0.41][i + 1], ['#bb8666', '#ede2d0', '#484740'][i + 1]);
      pot.scale.set(1.81, 1, 1.81);
      pot.position.set(i * f.w * 0.284, f.h, i ? 0.095 : -0.085);
      g.add(pot);
    }
  }
  return g;
}

export function furnitureModel(f, size, seed = 1) {
  const g = new THREE.Group();
  switch (f.kind) {
    case 'rug': {
      const rug = rbox(f.w, 0.012, f.d, 0.004, std(PALETTE.boucle, { map: rugTexture(), roughness: 1 }), 0, 0.006, 0);
      g.add(rug);
      break;
    }
    case 'lounge': g.add(lounge()); break;
    case 'bench': case 'banquette': g.add(bench(f)); break;
    case 'sofa': g.add(sofa(f)); break;
    case 'bed': g.add(bed(f)); break;
    case 'chair': case 'stool': case 'task-chair': g.add(seat(f, f.kind)); break;
    case 'plant': g.add(plantModel(f, seed)); break;
    case 'side-table': {
      const r = Math.min(f.w, f.d) / 2;
      const oak = M.walnut();
      g.add(asTop(cyl(r, r, 0.035, M.travertine(), 0, f.h - 0.0175, 0, 40)),
        cyl(0.083, 0.155, f.h - 0.035, oak, 0, (f.h - 0.035) / 2, 0, 28));
      break;
    }
    case 'cafe-table': {
      const r = Math.min(f.w, f.d) / 2;
      const bowl = vase(0.092, PALETTE.olive);
      bowl.position.y = f.h;
      g.add(bowl, cyl(0.079, 0.077, 0.03, brass(), 0, 0.691));
      g.add(asTop(cyl(r, r, 0.03, M.travertine(), 0, f.h - 0.015, 0, 40)));
      g.add(cyl(0.03, 0.03, f.h - 0.04, M.metal(), 0, (f.h - 0.04) / 2 + 0.01, 0, 12));
      g.add(cyl(0.22, 0.24, 0.02, M.metal(), 0, 0.01, 0, 32));
      break;
    }
    case 'coffee-table': {
      g.add(asTop(oval(f.w, f.d, 0.055, M.travertine(), f.h - 0.0275)));
      const oak = M.walnut();
      for (const side of [-1, 1]) g.add(cyl(0.143, 0.176, f.h - 0.055, oak, side * f.w * 0.265, (f.h - 0.055) / 2, 0));
      const b = bookStack(seed + 3);
      b.position.set(-f.w * 0.22, f.h, 0);
      g.add(b);
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std('#2f2b27', { roughness: 0.6, side: THREE.DoubleSide }));
      bowl.scale.y = 0.55;
      bowl.position.set(f.w * 0.2, f.h + 0.06, 0);
      g.add(bowl);
      break;
    }
    case 'dining-table': case 'desk': {
      const oak = M.oak();
      if (f.kind === 'desk') {
        g.add(asTop(rbox(f.w, 0.04, f.d, 0.015, oak, 0, f.h - 0.02, 0)),
          rbox(f.w * 0.95, 0.305, 0.036, 0.018, M.linen('#8ea09a'), 0, 0.886, -0.36),
          box(0.38, 0.61, 0.59, M.walnut(), -0.5, 0.33),
          box(0.34, 0.025, 0.55, M.metal(), -0.5, 0.0125),
          box(0.38, 0.015, 0.595, oak, -0.5, 0.481));
        for (const s of [-1, 1]) {
          g.add(box(0.03, f.h - 0.04, 0.03, M.metal(), s * (f.w / 2 - 0.06), (f.h - 0.04) / 2, -(f.d / 2 - 0.06)));
          g.add(box(0.03, f.h - 0.04, 0.03, M.metal(), s * (f.w / 2 - 0.06), (f.h - 0.04) / 2, f.d / 2 - 0.06));
          g.add(box(0.03, 0.03, f.d - 0.1, M.metal(), s * (f.w / 2 - 0.06), 0.015, 0));
        }
        const frame = M.metal();
        g.add(box(0.24, 0.012, 0.17, frame, 0, f.h + 0.006, -0.17),
          box(0.054, 0.24, 0.034, frame, 0, f.h + 0.13, -0.19),
          rbox(0.61, 0.36, 0.038, 0.013, frame, 0, f.h + 0.33, -0.155),
          box(0.58, 0.325, 0.004, std('#263744', { roughness: 0.28 }), 0, f.h + 0.333, -0.134),
          rbox(0.36, 0.014, 0.14, 0.005, M.paint('#ecebe8'), 0, f.h + 0.007, 0.122),
          rbox(0.066, 0.027, 0.099, 0.013, frame, 0.28, f.h + 0.0135, 0.123));
      } else {
        g.add(asTop(oval(f.w, f.d, 0.055, M.travertine(), 0.7225)),
          oval(f.w - 0.055, f.d - 0.055, 0.014, brass(), 0.691));
        for (const sign of [-1, 1]) g.add(cyl(0.146, 0.218, 0.685, oak, sign * f.w * 0.217, 0.343));
        g.add(arrangement(f.h));
      }
      break;
    }
    case 'nightstand': {
      const oak = M.oak();
      g.add(asTop(rbox(f.w, f.h - 0.05, f.d, 0.02, oak, 0, (f.h - 0.05) / 2 + 0.05, 0)));
      g.add(box(f.w - 0.1, 0.05, f.d - 0.1, std(PALETTE.slab, { roughness: 0.9 }), 0, 0.025, 0));
      g.add(box(f.w - 0.06, 0.006, 0.004, std('#2a2420'), 0, f.h * 0.62, f.d / 2 + 0.002));
      break;
    }
    case 'sideboard': g.add(cabinet(f, size, M.walnut(), M.walnut(), { fluted: true, decor: true, seed })); break;
    case 'dresser': g.add(cabinet(f, size, M.walnut(), M.walnut(), { decor: true, seed })); break;
    case 'console': {
      const top = M.travertine();
      g.add(asTop(box(f.w, 0.073, f.d, top, 0, f.h - 0.0365)));
      for (const side of [-1, 1]) g.add(box(0.13, f.h - 0.073, f.d, M.walnut(), side * f.w * 0.369, (f.h - 0.073) / 2));
      const pots = arrangement(f.h), books = bookStack(seed);
      pots.position.x = f.w * 0.25;
      books.position.set(-f.w * 0.19, f.h, 0);
      g.add(pots, books);
      break;
    }
    case 'counter': {
      g.add(cabinet(f, size, M.paint(PALETTE.greige), quartzite(), { legs: false }));
      // A single run of stone behind the hob.
      g.add(box(f.w, 0.6, 0.069, quartzite(), 0, f.h + 0.3, -f.d / 2 - 0.015));
      // Wall cabinets either side of a slim rangehood, handle-less, as a modern kitchen.
      const side = Math.max(0, (f.w - 0.9) / 2 - 0.02), top = f.h + 0.6, ch = Math.min(0.7, size.height - top - 0.36), cd = 0.34;
      const timber = std('#ffffff', { map: veneer(PALETTE.oak, false) });
      const panels = Math.max(1, Math.round(side / 0.53));
      for (const sx of [-1, 1]) if (side > 0.1) {
        for (let i = 0; i < panels; i++) g.add(rbox(side / panels - 0.008, ch, cd + 0.05, 0.004,
          timber, sx * (0.47 + side * (i + 0.5) / panels), top + ch / 2, (cd - f.d - 0.05) / 2));
      }
      const black = M.paint('#191a1c');
      g.add(rbox(0.67, 0.012, 0.45, 0.005, black, 0, f.h + 0.006, 0.025));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const zone = new THREE.Mesh(new THREE.RingGeometry(0.076, 0.078, 28), M.paint('#86837d'));
        zone.rotation.x = -Math.PI / 2;
        zone.position.set(sx * 0.16, f.h + 0.013, sz * 0.104 + 0.025);
        g.add(zone);
      }
      g.add(box(0.64, 0.51, 0.02, black, 0, 0.435, f.d / 2 + 0.012),
        box(0.53, 0.31, 0.012, M.paint('#323437'), 0, 0.39, f.d / 2 + 0.027),
        box(0.54, 0.022, 0.036, M.metal(), 0, 0.59, f.d / 2 + 0.04));
      if (f.w > 2.5) {
        const x = -f.w * 0.29;
        g.add(rbox(0.57, 0.009, 0.39, 0.004, M.metal(), x, f.h + 0.0045, 0.05));
        const spout = new THREE.CatmullRomCurve3([
          [0, 0, -0.18], [0, 0.29, -0.18], [0, 0.345, -0.09], [0, 0.29, 0], [0, 0.23, 0],
        ].map(([dx, dy, z]) => new THREE.Vector3(x + dx, f.h + dy, z)));
        g.add(new THREE.Mesh(new THREE.TubeGeometry(spout, 20, 0.015, 8), black));
      }
      g.add(rbox(0.9, 0.12, 0.5, 0.01, M.paint('#2b2a29'), 0, top + 0.06, -f.d / 2 + 0.25));
      // The rangehood's chimney runs up to the ceiling (tracks.js counts it as an obstacle).
      const chim = Math.max(ch - 0.12, (size?.height ?? top + ch) - top - 0.12);
      g.add(box(0.3, chim, 0.3, M.paint('#2b2a29'), 0, top + 0.12 + chim / 2, -f.d / 2 + 0.1));
      break;
    }
    case 'island': g.add(waterfall(f)); break;
    case 'bar': {
      g.add(cabinet(f, size, M.walnut(), M.travertine(), { legs: false, fluted: true }));
      if (f.w < 1.5) break;
      const frame = brass(), machine = M.paint('#dad4c7');
      const x = -f.w * 0.23;
      g.add(rbox(0.69, 0.31, 0.38, 0.035, machine, x, f.h + 0.155, 0),
        box(0.64, 0.04, 0.42, frame, x, f.h + 0.02, 0.04),
        rbox(0.72, 0.12, 0.47, 0.023, frame, x, f.h + 0.36, 0.045));
      for (let i = -2; i <= 2; i++) g.add(cyl(0.043, 0.035, 0.08, machine, x + i * 0.106, f.h + 0.46, 0.12, 16));
      // Timber shelves supported by uprights at the back of the bar.
      const w = f.w * 0.39, mid = f.w * 0.26, timber = M.oak();
      const rack = Math.min(1.02, size.height - f.h - 0.39);
      for (const side of [-1, 1]) g.add(box(0.025, rack, 0.04, frame, mid + side * (w / 2 - 0.02), f.h + rack / 2, -0.25));
      for (const y of [f.h + rack - 0.7, f.h + rack - 0.31]) {
        g.add(box(w, 0.025, 0.22, timber, mid, y, -0.16));
        for (let i = 0; i < Math.floor(w / 0.17); i++) {
          if (i % 4 === 3) continue;
          const jar = vase(0.19 + (i % 3) * 0.028, ['#ad7649', '#e6d8c4', '#687363'][i % 3]);
          jar.position.set(mid - w / 2 + 0.096 + i * 0.17, y + 0.0125, -0.155);
          g.add(jar);
        }
      }
      break;
    }
    case 'display': g.add(sculpture(f)); break;
    case 'shelving': g.add(gallery(f)); break;
    case 'library': g.add(library(f)); break;
    default: g.add(asTop(rbox(f.w, f.h, f.d, 0.02, M.oak(), 0, f.h / 2, 0)));
  }
  return g;
}

// Soft shadow under a piece (rugs excluded).
export function contactShadow(f) {
  const round = ['plant', 'side-table', 'cafe-table', 'stool', 'task-chair'].includes(f.kind);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(f.w + 0.35, f.d + 0.35),
    Object.assign(decal(round ? 0.7 : 0.9), { alphaMap: shadowTex() }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.004;
  m.userData.shadow = true;
  m.renderOrder = 1;
  return m;
}

// ---- Shell --------------------------------------------------------------------------------------

const WALL_T = 0.085;

function wallFeatureModel(ft, seed, glass) {
  const g = new THREE.Group();
  if (ft.kind === 'door') {
    // Painted architrave, a walnut leaf set just proud of the wall, a brushed handle.
    const trim = std('#2c2019');
    const t = 0.021;
    g.add(box(t, ft.hgt + t, 0.025, trim, -ft.w / 2 - t / 2, t / 2, 0.012), box(t, ft.hgt + t, 0.025, trim, ft.w / 2 + t / 2, t / 2, 0.012));
    g.add(box(ft.w + 2 * t, t, 0.025, trim, 0, ft.hgt / 2 + t / 2, 0.012));
    g.add(box(ft.w, ft.hgt, 0.02, std('#ffffff', { map: veneer(PALETTE.walnut, false) }), 0, 0, 0.01));
    const brass = std('#c59f68', { roughness: 0.44, metalness: 0.38 });
    g.add(box(0.14, 0.019, 0.038, brass, ft.w / 2 - 0.14, 0, 0.058),
      box(0.045, 0.18, 0.022, brass, ft.w / 2 - 0.09, -0.05, 0.031),
      box(0.009, ft.hgt - 0.02, 0.004, brass, -ft.w / 2 + 0.14, 0, 0.022));
    return g;
  }
  if (ft.kind === 'art') {
    g.add(box(ft.w + 0.05, ft.hgt + 0.05, 0.03, M.walnut(), 0, 0, 0.015));
    g.add(box(ft.w + 0.018, ft.hgt + 0.018, 0.004, M.paint('#faf5e9'), 0, 0, 0.032));
    const canvas = new THREE.Mesh(new THREE.PlaneGeometry(ft.w - 0.06, ft.hgt - 0.06), std('#ffffff', { map: artTexture(seed), roughness: 0.9 }));
    canvas.position.z = 0.035;
    g.add(canvas);
    return g;
  }
  // window: bronze frame, glass that shows the sky, linen curtains to the floor
  const frame = std('#4a4540', { roughness: 0.45, metalness: 0.4 });
  const t = 0.05;
  g.add(box(ft.w, t, 0.07, frame, 0, ft.hgt / 2 - t / 2, 0.035), box(ft.w, t, 0.07, frame, 0, -ft.hgt / 2 + t / 2, 0.035));
  g.add(box(t, ft.hgt - 2 * t, 0.07, frame, -ft.w / 2 + t / 2, 0, 0.035), box(t, ft.hgt - 2 * t, 0.07, frame, ft.w / 2 - t / 2, 0, 0.035));
  g.add(box(0.03, ft.hgt - 2 * t, 0.05, frame, 0, 0, 0.035));
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(ft.w - 2 * t, ft.hgt - 2 * t), glass);
  pane.position.z = 0.01;
  g.add(pane);
  g.add(box(ft.w + 0.1, 0.03, 0.12, std(PALETTE.skirting), 0, -ft.hgt / 2 - 0.015, 0.06));
  return g;
}

function curtains(ft, H) {
  const g = new THREE.Group();
  const mat = std(PALETTE.linen, { map: curtainTexture(), roughness: 1, side: THREE.DoubleSide });
  const h = H - 0.05;
  for (const s of [-1, 1]) {
    const folds = new THREE.PlaneGeometry(0.42, h, 50, 4);
    const p = folds.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = folds.attributes.uv.getX(i), v = folds.attributes.uv.getY(i);
      p.setZ(i, Math.sin(10 * Math.PI * u + v * 0.38) * (0.035 - v * 0.01));
      p.setX(i, p.getX(i) * (1.09 - v * 0.15));
    }
    folds.computeVertexNormals();
    const c = new THREE.Mesh(folds, mat);
    c.position.set(s * (ft.w / 2 + 0.13), h / 2 + 0.025, 0.13);
    g.add(c);
  }
  g.add(box(ft.w + 0.77, 0.025, 0.065, M.paint(PALETTE.plaster), 0, H - 0.0125, 0.13));
  return g;
}

// Soft contact at the perimeter, independent of texture repeats and room dimensions.
function shadeEdges(geo, width, height, floor = false) {
  const p = geo.attributes.position, rgb = [];
  for (let i = 0; i < p.count; i++) {
    const x = Math.max(0, width / 2 - Math.abs(p.getX(i)));
    const y = Math.max(0, height / 2 - Math.abs(p.getY(i)));
    const k = (1 - 0.55 * Math.exp(-x * 3.5)) * (1 - 0.52 * Math.exp(-y * 4));
    const v = k * (floor ? 1 : 0.88 + 0.12 * (p.getY(i) / height + 0.5));
    rgb.push(v, v, v);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  return geo;
}

// A soft view through the glass. A single small texture carries the sky and distant tree line.
const sky = () => canvasTexture('sky', [256, 128], (g, w, h) => {
  const r = rng(82), grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#97bad4');
  grad.addColorStop(0.62, '#fffbef');
  grad.addColorStop(1, '#a8b4ae');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 110; i++) {
    const x = r() * w, y = h * (0.74 + 0.14 * Math.sin(x / 32) + 0.3 * r());
    g.fillStyle = 'rgba(73,94,72,0.19)';
    g.beginPath();
    g.arc(x, y, 5 + r() * 20, 0, 2 * Math.PI);
    g.fill();
  }
}, { repeat: false });

// Walls are separate groups, keyed n/e/s/w, so the view can hide the ones between camera and room.
export function buildShell(size, features) {
  const { length: L, width: W, height: H } = size;
  const root = new THREE.Group();
  const walls = {};
  const fl = style.floor;
  const rough = { planks: 0.55, herringbone: 0.5, tiles: 0.45, concrete: 0.35, carpet: 1 }[fl.type];
  const floor = new THREE.Mesh(shadeEdges(new THREE.PlaneGeometry(L, W, 40, 40), L, W, true), std('#ffffff', { map: floorTexture(fl), vertexColors: true, roughness: rough }));
  const uv = floor.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L / 2.4, uv.getY(i) * W / 2.4);

  floor.rotation.x = -Math.PI / 2;
  root.add(floor);
  // Base slab top sits just under the floor plane (same height would z-fight).
  root.add(box(L + 2 * WALL_T, 0.11, W + 2 * WALL_T, std(PALETTE.slab, { roughness: 0.9 }), 0, -0.06, 0));

  const plasterMat = std(PALETTE.plaster, { map: plaster(), roughness: 0.95, vertexColors: true });
  // The back wall carries the style's accent colour (limewash, sage, deep green…).
  const accentMat = style.accent ? std(style.accent, { map: plaster(), roughness: 0.95, vertexColors: true }) : plasterMat;
  const cut = std(PALETTE.cut, { roughness: 0.9 });
  const skirting = std('#41362d');
  const edge = Object.assign(decal(0.6), { alphaMap: edgeTex() });
  const glass = std('#000000', { roughness: 0.38, metalness: 0, emissiveMap: sky() });
  glass.emissive = new THREE.Color('#9db3c9');

  // [face, length along wall, centre, rotation that turns +z into the room]
  const defs = {
    n: { len: L, pos: [0, -W / 2], rotY: 0 },
    s: { len: L, pos: [0, W / 2], rotY: Math.PI },
    w: { len: W, pos: [-L / 2, 0], rotY: Math.PI / 2 },
    e: { len: W, pos: [L / 2, 0], rotY: -Math.PI / 2 },
  };
  let seed = 1;
  for (const [face, d] of Object.entries(defs)) {
    const g = new THREE.Group();
    g.position.set(d.pos[0], 0, d.pos[1]);
    g.rotation.y = d.rotY;
    // In wall-local space the room is toward +z; the wall body sits behind z = 0.
    const extra = face === 'n' || face === 's' ? 2 * WALL_T : 0;
    const shell = new THREE.BoxGeometry(d.len + extra, H, WALL_T);
    // Replace the inward face with the subdivided plaster below. No coplanar faces.
    const index = Array.from(shell.index.array);
    index.splice(24, 6);
    shell.setIndex(index);
    shell.clearGroups();
    const slab = new THREE.Mesh(shell, cut);
    slab.position.set(0, H / 2, -WALL_T / 2);
    g.add(slab);
    const wall = shadeEdges(new THREE.PlaneGeometry(d.len, H, 36, 18), d.len, H);
    // A pale plaster head above darker joinery keeps the silhouette of the
    // track readable. Material groups share one continuous wall surface.
    let lining;
    if (face === 'n' && [STYLES.hospitality, STYLES.office, STYLES.dining].includes(style)) {
      const courses = Math.max(1, Math.round(18 * Math.min(0.62, H * (style === STYLES.office ? 0.22 : 0.16)) / H));
      const split = courses * 36 * 6;
      wall.addGroup(0, split, 0);
      wall.addGroup(split, wall.index.count - split, 1);
      lining = new THREE.Mesh(wall, [plasterMat, accentMat]);
    } else {
      lining = new THREE.Mesh(wall, face === 'n' ? accentMat : plasterMat);
    }
    lining.position.y = H / 2;
    g.add(lining);
    wallFinish(g, face, d.len, H, features);
    g.add(box(d.len - 0.016, 0.022, 0.008, skirting, 0, 0.016, 0.004));
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(d.len, 0.35), edge);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.003, 0.175);
    shadow.renderOrder = 1;
    g.add(shadow);
    // along-wall coordinate → wall-local x (n: +x; s: −x; w: plan y runs toward −local x… see rotY)
    const localX = (along) => (face === 'n' ? along - L / 2 : face === 's' ? L / 2 - along : face === 'w' ? W / 2 - along : along - W / 2);
    for (const ft of features.filter((x) => x.face === face)) {
      const m = wallFeatureModel(ft, seed++, glass);
      m.position.set(localX(ft.along), ft.h, 0);
      g.add(m);
      if (ft.kind === 'window' && [STYLES.living, STYLES.bedroom, STYLES.dining].includes(style)) {
        const c = curtains(ft, H);
        c.position.x = localX(ft.along);
        g.add(c);
      }
    }
    root.add(g);
    walls[face] = g;
  }
  return { root, walls, glass };
}
