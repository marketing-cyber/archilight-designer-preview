// Simplified 3D models of the fittings and furniture, built from product sizes.
// Units: metres, +y up. Each fitting model's origin is its mounting point:
//   pendant: bottom centre of the fitting (the scene adds the cable to the ceiling, from userData.cables);
//   wall light: on the wall surface, the fitting stands out along +z;
//   table / floor lamp: centre of the base, standing on its support.
// Parts that glow when lit carry userData.glow; userData.lightAt is the light source position.
//
// Real models: put a .glb in assets/models/ and list it in GLB_FILES under the product id
// (decorative) or handle (downlights, track heads). It replaces the simplified model, same origin rules.
import * as THREE from 'three';
import { downlightShape, headLayout } from './plan.js';
import { aimAngles } from './aim.js';

import { GLB_FILES } from './models-files.js';

export { GLB_FILES };
const DEG = Math.PI / 180;

export const FINISH = {
  'Stone White': '#efe9df', White: '#f2f2ee', Black: '#1b1d1c', 'Sage Green': '#9aa58c', 'Dark Grey': '#4a4c4a', Grey: '#8a8c88',
};

const glbCache = new Map();
const waiters = new Map(); // key → callbacks waiting for that model

// The loaded model if it is ready; otherwise starts loading and calls onReady once it is.
export const modelFailed = (key) => glbCache.get(key) === 'failed';

export function realModel(key, onReady) {
  const file = GLB_FILES[key];
  if (!file) return null;
  const hit = glbCache.get(key);
  if (hit instanceof THREE.Object3D) {
    // Geometry and textures are shared by every copy (never disposed); materials are per copy,
    // so one head's glow or finish never changes another.
    const copy = hit.clone(true);
    copy.traverse((o) => {
      if (!o.isMesh) return;
      // The lens is a plain lit surface that glows when switched on (the GLB's unlit white would look on when off).
      if (/LED[ _]face/.test(o.name)) o.material = glowMat('#f4f1ea');
      else o.material = [].concat(o.material).map((m) => m.clone()).at(0);
    });
    copy.userData.real = true;
    return copy;
  }
  if (hit === 'loading') { waiters.get(key).add(onReady); return null; }
  if (!hit) {
    glbCache.set(key, 'loading');
    waiters.set(key, new Set([onReady]));
    // The loader is fetched only once a real model is listed.
    import('three/addons/loaders/GLTFLoader.js')
      .then(({ GLTFLoader }) => new GLTFLoader().load(file, (g) => {
        g.scene.traverse((o) => { if (o.isMesh) o.geometry.userData.shared = true; });
        glbCache.set(key, g.scene);
        // Everyone who asked while it loaded (room and close-up) redraws — outside the loader's
        // callback, so an error while redrawing can't mark the model as failed.
        const ready = waiters.get(key);
        waiters.delete(key);
        setTimeout(() => { for (const fn of ready) fn(); }, 0);
      }, undefined, () => { glbCache.set(key, 'failed'); waiters.delete(key); }))
      .catch(() => { glbCache.set(key, 'failed'); waiters.delete(key); });
  }
  return null;
}

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...opts });
const glowMat = (color) => {
  const m = mat(color, { roughness: 0.5 });
  m.userData.glow = true;
  return m;
};

// Alabaster veining: soft diagonal clouds, drawn once (browser only; tests run without a canvas).
let veins = null;
function alabasterTexture() {
  if (veins || typeof document === 'undefined') return veins;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  let a = 7;
  const r = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  for (let i = 0; i < 60; i++) {
    const x = r() * 256, y = r() * 256, len = 40 + r() * 120;
    g.strokeStyle = `rgba(150,140,125,${0.05 + r() * 0.12})`;
    g.lineWidth = 2 + r() * 10;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + len * 0.3, y - len * 0.2 + r() * 20, x + len * 0.6, y - len * 0.4, x + len, y - len * 0.5);
    g.stroke();
  }
  veins = new THREE.CanvasTexture(c);
  veins.colorSpace = THREE.SRGBColorSpace;
  return veins;
}

// Alabaster: the body is the light, with its veining visible (as emissive map) when lit.
const stoneMat = (color) => {
  const m = glowMat(color);
  const t = alabasterTexture();
  if (t) { m.map = t; m.emissiveMap = t; }
  m.userData.stone = true;
  m.userData.base = color;
  return m;
};
const mesh = (geo, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
};
const rod = (len, r, material) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), material);

function capsule(radius, length, material) {
  return new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.001, length), 8, 20), material);
}

function group(parts, lightAt, cables = [new THREE.Vector3(0, 0, 0)]) {
  const g = new THREE.Group();
  g.add(...parts);
  g.userData.lightAt = lightAt;
  g.userData.cables = cables;
  return g;
}

// ---- Decorative fittings, by product id ---------------------------------------------------------

const PENDANTS = {
  'orbi-sphere-pendant': (w, h, m) => group([mesh(new THREE.SphereGeometry(w / 2, 32, 20), m, 0, w / 2, 0)], new THREE.Vector3(0, w / 2, 0), [new THREE.Vector3(0, w, 0)]),
  'orbi-disc-pendant': (w, h, m) => {
    const s = mesh(new THREE.SphereGeometry(w / 2, 32, 16), m, 0, h / 2, 0);
    s.scale.set(1, h / w, 0.45);
    return group([s], new THREE.Vector3(0, h / 2, 0), [new THREE.Vector3(0, h, 0)]);
  },
  'halo-pendant': (w, h, m) => {
    const tube = Math.min(0.03, h / 2);
    const ring = mesh(new THREE.TorusGeometry(w / 2 - tube, tube, 14, 64), m, 0, tube, 0);
    ring.rotation.x = Math.PI / 2;
    const r = w / 2 - tube;
    const cables = [0, 1, 2].map((i) => new THREE.Vector3(Math.cos((i * 2 * Math.PI) / 3) * r, tube * 2, Math.sin((i * 2 * Math.PI) / 3) * r));
    return group([ring], new THREE.Vector3(0, tube, 0), cables);
  },
  'vertical-spindle-pendant': (w, h, m) => group([mesh(capsule(w / 2, h - w, m).geometry, m, 0, h / 2, 0)], new THREE.Vector3(0, h / 2, 0), [new THREE.Vector3(0, h, 0)]),
  'horizontal-spindle-pendant': (w, h, m) => {
    const c = mesh(capsule(h / 2, w - h, m).geometry, m, 0, h / 2, 0);
    c.rotation.z = Math.PI / 2;
    return group([c], new THREE.Vector3(0, h / 2, 0), [new THREE.Vector3(-w * 0.35, h, 0), new THREE.Vector3(w * 0.35, h, 0)]);
  },
  'shade-pendant': (w, h, m) => {
    const shade = mesh(new THREE.CylinderGeometry(w * 0.3, w / 2, h, 32, 1, true), m, 0, h / 2, 0);
    shade.material = m.clone();
    shade.material.side = THREE.DoubleSide;
    shade.material.userData.glow = true;
    return group([shade], new THREE.Vector3(0, h * 0.4, 0), [new THREE.Vector3(0, h, 0)]);
  },
  'orbi-semi-sphere-pendant': (w, h, m, metal) => {
    const dome = mesh(new THREE.SphereGeometry(w / 2, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), m, 0, 0, 0);
    dome.material = m.clone();
    dome.material.side = THREE.DoubleSide;
    dome.material.userData.glow = true;
    const stem = rod(h - w / 2, 0.006, metal);
    stem.position.y = w / 2 + (h - w / 2) / 2;
    return group([dome, stem], new THREE.Vector3(0, w * 0.15, 0), [new THREE.Vector3(0, h, 0)]);
  },
};
PENDANTS['halo-pendant-340'] = PENDANTS['halo-pendant'];
PENDANTS['halo-pendant-790'] = PENDANTS['halo-pendant'];

const plate = (r, metal) => {
  const p = mesh(new THREE.CylinderGeometry(r, r, 0.015, 24), metal, 0, 0, 0.0075);
  p.rotation.x = Math.PI / 2;
  return p;
};

const WALLS = {
  'orbi-sphere-wall': (w, h, m, metal) => {
    const arm = rod(0.06, 0.008, metal);
    arm.rotation.x = Math.PI / 2;
    arm.position.z = 0.03;
    return group([plate(0.04, metal), arm, mesh(new THREE.SphereGeometry(w / 2, 32, 20), m, 0, 0, 0.05 + w / 2)], new THREE.Vector3(0, 0, 0.05 + w / 2));
  },
  'halo-wall': (w, h, m, metal) => {
    const tube = Math.min(0.03, h / 2);
    const ring = mesh(new THREE.TorusGeometry(w / 2 - tube, tube, 14, 64), m, 0, 0, 0.04);
    const stand = rod(0.04, 0.006, metal);
    stand.rotation.x = Math.PI / 2;
    stand.position.set(0, -(w / 2 - tube), 0.02);
    return group([ring, stand], new THREE.Vector3(0, 0, 0.08));
  },
  'spindle-wall': (w, h, m, metal) => {
    const c = mesh(capsule(h / 2, w - h, m).geometry, m, 0, 0, 0.03 + h / 2);
    c.rotation.z = Math.PI / 2;
    return group([plate(0.035, metal), c], new THREE.Vector3(0, 0, 0.03 + h / 2));
  },
  'disk-wall': (w, h, m) => {
    // Alabaster disc on a short stand-off, with the small white metal cap at its centre.
    const d = mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.025, 48), m, 0, 0, 0.05);
    d.rotation.x = Math.PI / 2;
    const cap = mesh(new THREE.CylinderGeometry(w * 0.12, w * 0.12, 0.012, 32), mat('#ecebe7', { metalness: 0.3, roughness: 0.35 }), 0, 0, 0.068);
    cap.rotation.x = Math.PI / 2;
    const stand = mesh(new THREE.CylinderGeometry(w * 0.15, w * 0.15, 0.04, 24), mat('#d9d6cf', { roughness: 0.5 }), 0, 0, 0.02);
    stand.rotation.x = Math.PI / 2;
    return group([stand, d, cap], new THREE.Vector3(0, 0, 0.09));
  },
  'bok-wall': (w, h, m) => group([mesh(new THREE.BoxGeometry(w, h, 0.1), m, 0, 0, 0.05)], new THREE.Vector3(0, 0, 0.12)),
  'cyra-wall': (w, h, m, metal, glow, body) => {
    // Ø w round light standing h off the wall: dark round back, white face, a ledge across the top
    // with the LED slot underneath (light falls down the face). Catalogue: 12 cm wide, 7.3 cm deep.
    const r = w / 2;
    const back = mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.92, h * 0.55, 32), mat('#1d1e1d', { roughness: 0.5 }), 0, 0, h * 0.275);
    back.rotation.x = Math.PI / 2;
    const face = mesh(new THREE.CylinderGeometry(r, r, h * 0.2, 40), body, 0, 0, h * 0.65);
    face.rotation.x = Math.PI / 2;
    const ledge = mesh(new THREE.BoxGeometry(w * 0.86, 0.008, h * 0.35), body, 0, r * 0.45, h * 0.75 + h * 0.175);
    const slot = mesh(new THREE.BoxGeometry(w * 0.6, 0.002, h * 0.2), glow, 0, r * 0.45 - 0.005, h * 0.75 + h * 0.15);
    return group([back, face, ledge, slot], new THREE.Vector3(0, r * 0.35, h + 0.02));
  },
  'uriah-wall': (w, h, m, metal, glow, body) => {
    const c = mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 28), body, 0, 0, w / 2 + 0.01);
    const top = mesh(new THREE.CircleGeometry(w / 2 - 0.01, 24), glow, 0, h / 2 + 0.001, w / 2 + 0.01);
    top.rotation.x = -Math.PI / 2;
    const bottom = mesh(new THREE.CircleGeometry(w / 2 - 0.01, 24), glow, 0, -h / 2 - 0.001, w / 2 + 0.01);
    bottom.rotation.x = Math.PI / 2;
    const g = group([c, top, bottom], new THREE.Vector3(0, 0, w / 2 + 0.01));
    g.userData.upDown = true;
    return g;
  },
};

const base = (r, metal) => mesh(new THREE.CylinderGeometry(r, r * 1.05, 0.015, 32), metal, 0, 0.0075, 0);

const LAMPS = {
  'orbi-sphere-table': (w, h, m, metal) => group([base(w * 0.35, metal), mesh(new THREE.SphereGeometry(w / 2, 32, 20), m, 0, 0.012 + w / 2, 0)], new THREE.Vector3(0, w / 2, 0)),
  'orbi-oval-table': (w, h, m, metal) => {
    const s = mesh(new THREE.SphereGeometry(w / 2, 32, 20), m, 0, 0.012 + (h - 0.012) / 2, 0);
    s.scale.y = (h - 0.012) / w;
    return group([base(w * 0.35, metal), s], new THREE.Vector3(0, h / 2, 0));
  },
  'aksel-table': (w, h, m, metal, glow, body) => {
    const stem = rod(h - 0.06, 0.006, body);
    stem.position.y = (h - 0.06) / 2;
    const head = mesh(new THREE.CylinderGeometry(w * 0.3, w * 0.36, 0.06, 24), body, 0, h - 0.03, 0);
    const lens = mesh(new THREE.CircleGeometry(w * 0.3, 20), glow, 0, h - 0.061, 0);
    lens.rotation.x = Math.PI / 2;
    return group([base(w / 2, body), stem, head, lens], new THREE.Vector3(0, h - 0.08, 0));
  },
  'lexi-table': (w, h, m, metal, glow, body) => {
    const stem = mesh(new THREE.CylinderGeometry(0.03, 0.045, h * 0.7, 24), body, 0, h * 0.35, 0);
    const dome = mesh(new THREE.SphereGeometry(w / 2, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), body, 0, h - w / 2, 0);
    dome.material = body.clone();
    dome.material.side = THREE.DoubleSide;
    const under = mesh(new THREE.CircleGeometry(w / 2 - 0.005, 32), glow, 0, h - w / 2 - 0.001, 0);
    under.rotation.x = Math.PI / 2;
    return group([stem, dome, under], new THREE.Vector3(0, h - w / 2 - 0.05, 0));
  },
  'tri-spear-floor': (w, h, m, metal, glow, body) => {
    const apex = new THREE.Vector3(0, h * 0.9, 0);
    const legs = [0, 1, 2].map((i) => {
      const foot = new THREE.Vector3(Math.cos((i * 2 * Math.PI) / 3) * w / 2, 0, Math.sin((i * 2 * Math.PI) / 3) * w / 2);
      const len = foot.distanceTo(apex);
      const leg = rod(len, 0.01, body);
      leg.position.copy(foot).add(apex).multiplyScalar(0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), apex.clone().sub(foot).normalize());
      return leg;
    });
    const shade = mesh(new THREE.ConeGeometry(0.12, 0.2, 32, 1, true), body, 0, h - 0.1, 0);
    shade.material = body.clone();
    shade.material.side = THREE.DoubleSide;
    const lens = mesh(new THREE.CircleGeometry(0.11, 24), glow, 0, h - 0.19, 0);
    lens.rotation.x = Math.PI / 2;
    return group([...legs, shade, lens], new THREE.Vector3(0, h - 0.25, 0));
  },
};

// Alabaster glows through its whole body; painted fittings glow only at their diffuser.
export function decorModel(p) {
  const w = p.widthCm / 100, h = p.heightCm / 100;
  const stone = p.finish === 'Stone White';
  const body = stone ? stoneMat(FINISH[p.finish]) : mat(FINISH[p.finish] || '#ddd', { roughness: 0.45 });
  const metal = mat('#c9b48a', { metalness: 0.6, roughness: 0.35 });
  const glow = glowMat('#fff6e8');
  const make = { pendant: PENDANTS, wall: WALLS, table: LAMPS, floor: LAMPS }[p.kind][p.id];
  // Alabaster: the body is the light. Painted fittings: diffusers glow, `body` stays painted.
  if (make) return make(w, h, stone ? body : glow, metal, glow, body);
  // Unknown shape: a glowing sphere of the right size.
  return group([mesh(new THREE.SphereGeometry(Math.min(w, h) / 2, 24, 16), glow, 0, h / 2, 0)], new THREE.Vector3(0, h / 2, 0), [new THREE.Vector3(0, h, 0)]);
}

// ---- Architectural fittings ----------------------------------------------------------------------

// Recessed downlight: trim flush with the ceiling, origin at the ceiling surface, face down.
// `inCeiling`: also draw the housings hidden above the ceiling (real depth = catalogue height).
export function downlightModel(p, finish, { inCeiling = false } = {}) {
  // The trim glows too, so a lit downlight still shows as a light when the room is seen from above.
  const trim = glowMat(FINISH[finish] || FINISH[String(finish).split(' ')[0]] || FINISH.White);
  const glow = glowMat('#fff6e8');
  const dark = mat('#141414', { roughness: 0.8 });
  const housingMat = mat('#2a2b2a', { roughness: 0.5, metalness: 0.3 });
  // Real face size from the catalogue: the trim is exactly w × d, the heads share it.
  const { rows, cols, cell, trim: tshape, w, d } = headLayout(p.name, p.dims);
  const parts = [];
  if (tshape === 'round') parts.push(mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.01, 32), trim, 0, -0.005, 0));
  else parts.push(mesh(new THREE.BoxGeometry(w, 0.01, d), trim, 0, -0.005, 0));
  const pitch = w / cols, rowPitch = d / rows;
  const head = Math.min(pitch, rowPitch) * 0.72;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c - (cols - 1) / 2) * pitch, z = (r - (rows - 1) / 2) * rowPitch;
      // A dark reflector cell with the glowing LED face inside it: the heads read as separate.
      const cellGeo = cell === 'round' ? new THREE.CylinderGeometry(head / 2, head / 2, 0.003, 24) : new THREE.BoxGeometry(head, 0.003, head);
      const faceGeo = cell === 'round' ? new THREE.CylinderGeometry(head * 0.3, head * 0.3, 0.002, 20) : new THREE.BoxGeometry(head * 0.55, 0.002, head * 0.55);
      parts.push(mesh(cellGeo, dark, x, -0.011, z), mesh(faceGeo, glow, x, -0.013, z));
      if (inCeiling) {
        // Each head's housing above the ceiling, as deep as the catalogue says.
        const depth = Math.max(0.02, (p.dims?.[2] || 5) / 100);
        const housing = cell === 'round' ? new THREE.CylinderGeometry(head * 0.45, head * 0.45, depth, 20) : new THREE.BoxGeometry(head * 0.85, depth, head * 0.85);
        parts.push(mesh(housing, housingMat, x, depth / 2, z));
      } else {
        // Only what shows below the ceiling. The room is seen from above with the ceiling cut away,
        // so the face pattern is mirrored on top of the trim: you see the shape a person sees looking up.
        parts.push(mesh(cellGeo, dark, x, 0.0015, z), mesh(faceGeo, glow, x, 0.0035, z));
      }
    }
  }
  return group(parts, new THREE.Vector3(0, -0.02, 0));
}

// Track spotlight hanging from the track (origin), aimed toward -z (the back wall) and down.
export function trackHeadModel(p, finish) {
  const body = mat(FINISH[finish] || FINISH[String(finish).split(' ')[0]] || FINISH.Black, { roughness: 0.35 });
  const glow = glowMat('#fff6e8');
  const adaptor = mesh(new THREE.BoxGeometry(0.04, 0.03, 0.03), body, 0, -0.015, 0);
  const stem = rod(0.05, 0.006, body);
  stem.position.y = -0.055;
  const head = new THREE.Group();
  const can = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.11, 24), body);
  const lens = mesh(new THREE.CircleGeometry(0.026, 20), glow, 0, -0.0551, 0);
  lens.rotation.x = Math.PI / 2;
  head.add(can, lens);
  head.position.y = -0.1;
  head.rotation.x = 0.7; // lens turns toward −z, the back wall
  return group([adaptor, stem, head], new THREE.Vector3(0, -0.13, 0));
}

// ---- Real KC track heads (GLB) ---------------------------------------------------------------------

// GLTFLoader turns spaces in node names into underscores, so patterns accept both.
const named = (obj, re) => { const out = []; obj.traverse((o) => { if (re.test(o.name)) out.push(o); }); return out; };

// Point every head of a GLB track light along `dir` (in the model's parent space; the model itself is not rotated).
export function aimHead(obj, dir) {
  const { yaw, tilt } = aimAngles(dir);
  for (const r of named(obj, /^Rotation[ _]pivot/)) r.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw * DEG);
  for (const t of named(obj, /^Tilt[ _]pivot/)) t.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -tilt * DEG);
  obj.updateMatrixWorld(true);
}

// Tito hangs on a cable: drop the body to `drop` metres below the track (the GLB rests at 1.5 m).
export function hangHead(obj, drop) {
  const body = named(obj, /^Body$/)[0], cable = named(obj, /^Cable$/)[0];
  if (!body) return;
  body.position.y = -drop;
  if (cable) cable.scale.y = drop / 1.5;
  obj.updateMatrixWorld(true);
}

// World position and direction of each light-emitting face (Twin: two).
export function emittersOf(obj) {
  obj.updateMatrixWorld(true);
  return named(obj, /LED[ _]face/).map((face) => {
    let p = face.parent;
    while (p && !/^Tilt[ _]pivot/.test(p.name)) p = p.parent;
    const q = (p || obj).getWorldQuaternion(new THREE.Quaternion());
    // The face geometry can sit away from its node's origin (Tito), so use the geometry's centre.
    return { pos: new THREE.Box3().setFromObject(face).getCenter(new THREE.Vector3()), dir: new THREE.Vector3(0, -1, 0).applyQuaternion(q) };
  });
}
