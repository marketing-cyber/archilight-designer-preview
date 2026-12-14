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
// furniture colours and the backdrop behind the cut-away. `useStyle(room)` before building.
export const STYLES = {
  // Modern, as real homes and fit-outs look now: warm-white walls, pale oak and stone floors,
  // black and brushed-metal details, one quiet feature wall at most.
  living: {
    name: 'Modern warm minimal', floor: { type: 'planks', color: '#c9a77f', plank: 0.2 }, accent: '#dcd6cc', backdrop: ['#3a3836', '#141312'],
    palette: { plaster: '#f1eee8', skirting: '#f1eee8', walnut: '#3d3631', boucle: '#e6e1d8', clay: '#b59a7a', olive: '#7f8270' },
  },
  kitchen: {
    name: 'Modern monochrome', floor: { type: 'planks', color: '#cbb08c', plank: 0.2 }, backdrop: ['#2d3236', '#111416'],
    palette: { plaster: '#f3f2ef', skirting: '#f3f2ef', oak: '#2b2a29', walnut: '#2b2a29', travertine: '#ecebe7', greige: '#e9e7e2', stone: '#d9d6d0' },
  },
  bedroom: {
    name: 'Soft sage', floor: { type: 'planks', color: '#c6a47c', plank: 0.2 }, accent: '#c3c8b8', backdrop: ['#2e3530', '#121513'],
    palette: { plaster: '#efede6', skirting: '#efede6', boucle: '#ece7dd', clay: '#c4a484', olive: '#8d9a7c', stone: '#d9cfbf', walnut: '#5a4536' },
  },
  dining: {
    name: 'Warm contemporary', floor: { type: 'herringbone', color: '#b98e66' }, accent: '#8e8a84', backdrop: ['#2b2620', '#0f0d0b'],
    palette: { plaster: '#eeebe5', skirting: '#eeebe5', walnut: '#3a2c22', oak: '#a97f58', olive: '#6b7657', boucle: '#e2dbcf', clay: '#a8774f' },
  },
  office: {
    name: 'Bright workplace', floor: { type: 'carpet', color: '#8d8c89' }, accent: '#e3e3e0', backdrop: ['#2b3238', '#111417'],
    palette: { plaster: '#f4f4f2', skirting: '#f4f4f2', oak: '#d8c4a5', olive: '#5d6166' },
  },
  retail: {
    name: 'Gallery concrete', floor: { type: 'concrete', color: '#b3b0aa' }, accent: '#e8e4de', backdrop: ['#2f2f2e', '#121212'],
    palette: { plaster: '#f3f2ef', skirting: '#d9d6d1', travertine: '#f0ede8', oak: '#c9ab84' },
  },
  hospitality: {
    name: 'Modern café', floor: { type: 'concrete', color: '#a9a49c' }, accent: '#33403a', backdrop: ['#36291f', '#140f0b'],
    palette: { plaster: '#efebe4', skirting: '#e3ddd3', oak: '#b88d62', walnut: '#3b2f26', olive: '#6f7a63' },
  },
  corridor: {
    name: 'Hotel stone', floor: { type: 'tiles', color: '#d3cdc3', grout: '#c4bdb2', size: 0.6 }, accent: '#d8d2c8', backdrop: ['#262b33', '#0e1013'],
    palette: { plaster: '#f0ede7', walnut: '#4a3a2e' },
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
function canvasTexture(key, size, draw, { repeat = true, color = true } = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = size[0]; c.height = size[1];
  draw(c.getContext('2d'), c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

const shade = (hex, f) => {
  const c = new THREE.Color(hex);
  return `#${c.multiplyScalar(f).getHexString()}`;
};

// Speckle multiplied over a material colour (values near white keep the colour).
function speckle(g, w, h, seed, amount, count) {
  const r = rng(seed);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const v = Math.round(255 - r() * amount);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

// Floors: one texture covers 2.4 m (1024 px). Planks run along x; herringbone, tiles, polished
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
  return canvasTexture(`floor-${JSON.stringify(f)}`, [1024, 1024], (g, w, h) => {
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
          g.fillRect(x, y, 1.5, row);
          x += len;
        }
        g.fillStyle = 'rgba(40,25,15,0.35)';
        g.fillRect(0, y, w, 1.2);
      }
    } else if (f.type === 'herringbone') {
      // Staircases of an L × B plank pair, repeated every (L, −L): an exact herringbone tiling.
      const B = w / 20, L = 5 * B; // 0.12 × 0.6 m planks; the pattern repeats every 10 B, so it tiles seamlessly
      const plank = (x, y, pw, ph, vertical) => {
        g.fillStyle = shade(f.color, 0.85 + r() * 0.25);
        g.fillRect(x, y, pw, ph);
        woodLines(g, r, x, y, vertical ? ph : pw, vertical ? pw : ph, vertical);
        g.strokeStyle = 'rgba(35,20,10,0.4)';
        g.lineWidth = 1;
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
          g.fillRect(x + 1.5, y + 1.5, t - 3, t - 3);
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
        const grd = g.createRadialGradient(cx, cy, 0, cx, cy, 60 + r() * 160);
        const dark = r() > 0.5;
        grd.addColorStop(0, `rgba(${dark ? '0,0,0' : '255,255,255'},${0.03 + r() * 0.05})`);
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, w, h);
      }
      const n = f.type === 'carpet' ? 60000 : 9000;
      for (let i = 0; i < n; i++) {
        const v = r() > 0.5 ? 255 : 0;
        g.fillStyle = `rgba(${v},${v},${v},${f.type === 'carpet' ? 0.06 : 0.04})`;
        g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
      }
    }
  });
}
export const oakFloor = () => floorTexture();

export const plaster = () => canvasTexture('plaster', [512, 512], (g, w, h) => {
  speckle(g, w, h, 11, 8, 9000);
  const r = rng(12);
  for (let i = 0; i < 40; i++) {
    // Same centre for both circles: different centres draw cone-shaped wedges (visible triangles).
    const x = r() * w, y = r() * h;
    const grd = g.createRadialGradient(x, y, 0, x, y, 40 + r() * 80);
    grd.addColorStop(0, 'rgba(0,0,0,0.025)');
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

export const rugTexture = () => canvasTexture('rug', [512, 512], (g, w, h) => {
  speckle(g, w, h, 41, 30, 30000);
  g.strokeStyle = 'rgba(120,100,75,0.35)';
  g.lineWidth = 10;
  g.strokeRect(22, 22, w - 44, h - 44);
  g.strokeStyle = 'rgba(120,100,75,0.18)';
  g.lineWidth = 3;
  g.strokeRect(40, 40, w - 80, h - 80);
}, { repeat: false });

export const curtainTexture = () => canvasTexture('curtain', [256, 64], (g, w, h) => {
  for (let x = 0; x < w; x++) {
    const v = Math.round(225 + 30 * Math.sin((x / w) * Math.PI * 10));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, 0, 1, h);
  }
});

const ART_PALETTES = [
  ['#ebe6dd', '#934a30', '#929789', '#303532'],
  ['#e4dccd', '#a9705a', '#d3b58f', '#5d6250'],
];

export function artTexture(seed) {
  return canvasTexture(`art-${seed}`, [384, 512], (g, w, h) => {
    const [bg, a, b, c] = ART_PALETTES[seed % ART_PALETTES.length];
    const r = rng(seed + 5);
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    // Overlapping ridgelines. The seed changes the silhouette for each print.
    for (const [i, ink] of [b, a, c].entries()) {
      g.fillStyle = ink;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x++) {
        const t = x / w, y = 0.36 + i * 0.19 + 0.13 * Math.sin(4 * t + seed + i * 2);
        g.lineTo(x, h * (y + 0.025 * Math.cos(t * 12 + i) + r() * 0.012));
      }
      g.lineTo(w, h);
      g.fill();
    }
    g.fillStyle = '#fff8e4';
    g.beginPath();
    g.arc(0.68 * w, 0.23 * h, h * 0.074, 0, Math.PI * 2);
    g.fill();
  }, { repeat: false });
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
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, rad >= 0.035 ? 3 : 1, rad), material);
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
  for (let c = 0; c < 12; c++) {
    const a = c * 2.4, rad = 0.13 + r() * 0.08;
    const base = new THREE.Vector3(0, potH + trunkH * (0.34 + c * 0.048), 0);
    const tip = new THREE.Vector3(Math.cos(a) * rad, Math.min(f.h - 0.13, base.y + 0.26 + r() * 0.19), Math.sin(a) * rad);
    const branch = cyl(0.002, 0.006, tip.distanceTo(base), bark, 0, 0, 0, 5);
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
    const v = vase(0.3, '#d6cbb9');
    v.position.set(front.x ? 0 : len * 0.23, f.h, front.x ? -len * 0.23 : 0);
    g.add(v);
    const b = bookStack(seed);
    b.position.set(front.x ? 0 : -f.w * 0.12, f.h, front.x ? f.d * 0.12 : 0);
    g.add(b);
  }
  return g;
}

function seat(f, kind) {
  const g = new THREE.Group();
  const back = f.back || -1;
  const metal = M.metal();
  if (kind === 'stool') {
    g.add(cyl(0.02, 0.02, f.h - 0.05, metal, 0, (f.h - 0.05) / 2, 0, 10));
    g.add(cyl(0.17, 0.19, 0.015, metal, 0, 0.008, 0));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.008, 6, 28), metal);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.28;
    g.add(ring, box(0.28, 0.013, 0.014, metal, 0, 0.28, 0));
    g.add(rbox(0.38, 0.06, 0.38, 0.025, M.boucle(), 0, f.h - 0.03, 0));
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
  const oak = M.oak();
  g.add(...legs4(f.w - 0.02, f.d - 0.02, 0.44, 0.04, oak, 0.015));
  g.add(rbox(f.w, 0.045, f.d, 0.015, oak, 0, 0.455, 0));
  g.add(rbox(f.w - 0.06, 0.04, f.d - 0.06, 0.018, M.linen(PALETTE.clay), 0, 0.495, 0));
  for (const side of [-1, 1]) g.add(cyl(0.014, 0.017, f.h - 0.51, oak,
    side * (f.w / 2 - 0.043), (f.h + 0.42) / 2, back * (f.d / 2 - 0.022), 10));
  const rest = rbox(f.w, 0.16, 0.04, 0.018, oak, 0, f.h - 0.08, back * (f.d / 2 - 0.022));
  rest.rotation.x = 0.09 * back;
  g.add(rest);
  return g;
}

function sofa(f) {
  const g = new THREE.Group();
  const back = f.back || -1;
  const fab = M.boucle();
  g.add(box(f.w - 0.12, 0.06, f.d - 0.12, std(PALETTE.slab, { roughness: 0.9 }), 0, 0.03, 0));
  g.add(rbox(f.w - 0.025, 0.245, f.d - 0.025, 0.05, fab, 0, 0.1825, 0));
  const armW = 0.2, inner = f.w - armW * 2;
  const n = inner > 1.9 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const cx = -inner / 2 + (inner * (i + 0.5)) / n;
    g.add(rbox(inner / n - 0.009, 0.17, f.d - 0.23, 0.064, fab, cx, 0.39, -back * 0.105)); // seat cushions sit forward of the back cushions
    g.add(rbox(inner / n - 0.009, 0.48, 0.235, 0.085, fab, cx, 0.54, back * (f.d / 2 - 0.12)));
  }
  for (const s of [-1, 1]) g.add(rbox(armW, 0.36, f.d, 0.075, fab, s * (f.w / 2 - armW / 2), 0.48, 0));
  const pillows = [PALETTE.clay, PALETTE.olive];
  pillows.forEach((c, i) => {
    const p = rbox(0.42, 0.4, 0.13, 0.06, M.linen(c), (i ? 1 : -1) * (inner / 2 - 0.3), 0.66, back * (f.d / 2 - 0.328));
    p.rotation.z = (i ? -1 : 1) * 0.12;
    p.rotation.x = back * 0.15;
    g.add(p);
  });
  return g;
}

function bed(f) {
  const g = new THREE.Group();
  const back = f.back || -1;
  const up = M.boucle(PALETTE.stone);
  g.add(rbox(f.w, 0.3, f.d, 0.05, up, 0, 0.15, 0));
  g.add(rbox(f.w - 0.06, 0.18, f.d - 0.14, 0.06, M.linen('#f4f1ec'), 0, 0.39, -back * 0.04));
  g.add(rbox(f.w + 0.03, 0.07, f.d * 0.68, 0.035, M.linen(PALETTE.linen), 0, 0.5, -back * f.d * 0.16));
  g.add(rbox(f.w + 0.05, 0.05, 0.42, 0.025, M.linen(PALETTE.clay), 0, 0.545, -back * (f.d / 2 - 0.3)));
  // Channel upholstery, kept within the footprint at the head of the bed.
  const pw = (f.w + 0.08) / 6;
  for (let i = 0; i < 6; i++) g.add(rbox(pw - 0.004, 1.1, 0.095, 0.036, up,
    (i - 2.5) * pw, 0.55, back * (f.d / 2 - 0.043)));
  for (const s of [-1, 1]) {
    const p = rbox(f.w * 0.42, 0.15, 0.4, 0.07, M.linen('#faf8f4'), s * f.w * 0.23, 0.565, back * (f.d / 2 - 0.32));
    p.rotation.x = back * 0.35;
    g.add(p);
  }
  const c = rbox(0.42, 0.32, 0.12, 0.05, M.linen(PALETTE.olive), 0, 0.63, back * (f.d / 2 - 0.55));
  c.rotation.x = back * 0.25;
  g.add(c);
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
    case 'sofa': g.add(sofa(f)); break;
    case 'bed': g.add(bed(f)); break;
    case 'chair': case 'stool': case 'task-chair': g.add(seat(f, f.kind)); break;
    case 'plant': g.add(plantModel(f, seed)); break;
    case 'side-table': {
      const r = Math.min(f.w, f.d) / 2;
      const oak = M.oak();
      g.add(asTop(cyl(r, r, 0.035, oak, 0, f.h - 0.0175, 0, 40)));
      g.add(cyl(0.05, 0.06, f.h - 0.06, oak, 0, (f.h - 0.06) / 2 + 0.025, 0, 20));
      g.add(cyl(r * 0.7, r * 0.75, 0.025, oak, 0, 0.0125, 0, 40));
      break;
    }
    case 'cafe-table': {
      const r = Math.min(f.w, f.d) / 2;
      g.add(asTop(cyl(r, r, 0.03, M.travertine(), 0, f.h - 0.015, 0, 40)));
      g.add(cyl(0.03, 0.03, f.h - 0.04, M.metal(), 0, (f.h - 0.04) / 2 + 0.01, 0, 12));
      g.add(cyl(0.22, 0.24, 0.02, M.metal(), 0, 0.01, 0, 32));
      break;
    }
    case 'coffee-table': {
      g.add(asTop(rbox(f.w, 0.055, f.d, 0.026, M.travertine(), 0, f.h - 0.0275, 0)));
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
      g.add(asTop(rbox(f.w, 0.04, f.d, 0.015, oak, 0, f.h - 0.02, 0)));
      if (f.kind === 'desk') {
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
        for (const s of [-1, 1]) g.add(rbox(0.1, f.h - 0.04, f.d * 0.6, 0.03, oak, s * (f.w / 2 - 0.3), (f.h - 0.04) / 2, 0));
        const v = vase(0.26, '#cbbfae');
        v.position.set(0, f.h, 0);
        g.add(v);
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
    case 'console': g.add(cabinet(f, size, M.walnut(), M.travertine(), { fluted: true, decor: true, seed })); break;
    case 'counter': {
      g.add(cabinet(f, size, M.paint(PALETTE.greige), M.travertine(), { legs: false }));
      // splashback and a floating oak shelf on the wall behind
      g.add(box(f.w, 0.6, 0.069, M.travertine(), 0, f.h + 0.3, -f.d / 2 - 0.015));
      // Wall cabinets either side of a slim rangehood, handle-less, as a modern kitchen.
      const side = Math.max(0, (f.w - 0.9) / 2 - 0.02), top = f.h + 0.6, ch = 0.7, cd = 0.34;
      const timber = std('#ffffff', { map: woodGrain('ash', '#aa8260') });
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
    case 'island': g.add(cabinet(f, size, M.oak(), M.travertine(), { legs: false, fluted: true })); break;
    case 'bar': {
      g.add(cabinet(f, size, M.walnut(), M.travertine(), { legs: false, fluted: true }));
      if (f.w < 1.5) break;
      const frame = M.metal(), machine = M.paint('#dad4c7');
      const x = -f.w * 0.23;
      g.add(rbox(0.69, 0.31, 0.38, 0.035, machine, x, f.h + 0.155, 0),
        box(0.64, 0.04, 0.42, frame, x, f.h + 0.02, 0.04),
        rbox(0.72, 0.12, 0.47, 0.023, frame, x, f.h + 0.36, 0.045));
      for (let i = -2; i <= 2; i++) g.add(cyl(0.043, 0.035, 0.08, machine, x + i * 0.106, f.h + 0.46, 0.12, 16));
      // Timber shelves supported by uprights at the back of the bar.
      const w = f.w * 0.39, mid = f.w * 0.26, timber = M.oak();
      for (const side of [-1, 1]) g.add(box(0.025, 1.02, 0.04, frame, mid + side * (w / 2 - 0.02), f.h + 0.51, -0.25));
      for (const y of [f.h + 0.32, f.h + 0.71]) {
        g.add(box(w, 0.025, 0.22, timber, mid, y, -0.16));
        for (let i = 0; i < Math.floor(w / 0.17); i++) {
          const jar = vase(0.19 + (i % 3) * 0.028, ['#ad7649', '#e6d8c4', '#687363'][i % 3]);
          jar.position.set(mid - w / 2 + 0.096 + i * 0.17, y + 0.0125, -0.155);
          g.add(jar);
        }
      }
      break;
    }
    case 'display': {
      g.add(box(f.w - 0.1, 0.075, f.d - 0.1, M.walnut(), 0, 0.0375, 0));
      g.add(asTop(rbox(f.w, f.h - 0.075, f.d, 0.018, M.travertine(), 0, (f.h + 0.075) / 2, 0)));
      const colors = ['#974e31', '#42493b', '#e0caaa'];
      for (let i = 0; i < 3; i++) {
        const pot = vase([0.31, 0.49, 0.23][i], colors[(seed + i) % 3]);
        pot.scale.set(1.55, 1, 1.55);
        pot.position.set((i - 1) * 0.29, f.h, i === 1 ? -0.11 : 0.09);
        g.add(pot);
      }
      break;
    }
    case 'shelving': {
      const oak = M.oak();
      for (const s of [-1, 1]) g.add(box(0.03, f.h, f.d, oak, s * (f.w / 2 - 0.015), f.h / 2, 0));
      // Vertical supports carry the long wall run behind the merchandise.
      const bays = Math.ceil(f.w / 1.25);
      for (let i = 1; i < bays; i++) g.add(box(0.035, f.h, 0.05, oak,
        f.w * (i / bays - 0.5), f.h / 2, -f.d / 2 + 0.025));
      const r = rng(seed + 9);
      const colors = ['#e2d9c8', '#b9a58a', '#8c8a76', '#cfc7b8', '#6d4c35'];
      for (let i = 0; i < 5; i++) {
        const y = 0.1 + (i * (f.h - 0.15)) / 4;
        g.add(box(f.w - 0.06, 0.025, f.d - 0.05, oak, 0, y, 0.025));
        if (i === 4) continue;
        for (let x = -f.w / 2 + 0.2; x < f.w / 2 - 0.2; x += 0.35 + r() * 0.35) {
          const ob = r() > 0.5 ? vase(0.15 + r() * 0.15, colors[Math.floor(r() * 5)])
            : box(0.18, 0.2 + r() * 0.1, 0.25, M.paint(colors[Math.floor(r() * 5)]), 0, 0, 0);
          ob.position.set(x, y + 0.0125 + (ob.geometry.type === 'BoxGeometry' ? ob.geometry.parameters.height / 2 : 0), 0);
          g.add(ob);
        }
      }
      break;
    }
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
    const trim = std(PALETTE.skirting || PALETTE.plaster, { roughness: 0.6 });
    const t = 0.06;
    g.add(box(t, ft.hgt + t, 0.025, trim, -ft.w / 2 - t / 2, t / 2, 0.012), box(t, ft.hgt + t, 0.025, trim, ft.w / 2 + t / 2, t / 2, 0.012));
    g.add(box(ft.w + 2 * t, t, 0.025, trim, 0, ft.hgt / 2 + t / 2, 0.012));
    g.add(box(ft.w, ft.hgt, 0.02, M.walnut(), 0, 0, 0.01));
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
  const h = H - 0.15;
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
  g.add(box(ft.w + 0.77, 0.126, 0.046, M.paint(PALETTE.skirting), 0, H - 0.063, 0.15));
  return g;
}

// Soft contact at the perimeter, independent of texture repeats and room dimensions.
function shadeEdges(geo, width, height, floor = false) {
  const p = geo.attributes.position, rgb = [];
  for (let i = 0; i < p.count; i++) {
    const x = Math.max(0, width / 2 - Math.abs(p.getX(i)));
    const y = Math.max(0, height / 2 - Math.abs(p.getY(i)));
    const k = (1 - 0.38 * Math.exp(-x * 4)) * (1 - 0.35 * Math.exp(-y * 4));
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
  const skirting = std(PALETTE.skirting, { roughness: 0.6 });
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
    const lining = new THREE.Mesh(shadeEdges(new THREE.PlaneGeometry(d.len, H, 36, 18), d.len, H),
      face === 'n' ? accentMat : plasterMat);
    lining.position.y = H / 2;
    g.add(lining);
    g.add(box(d.len - 0.028, 0.08, 0.014, skirting, 0, 0.04, 0.007));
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
