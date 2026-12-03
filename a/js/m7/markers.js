// Tiny lights are easy to find (both M7 planners). M7 heads are drawn at their true catalogue size
// (a Pan is 26 mm across), so from across the room a head can be only a few pixels wide. While a head
// is under about 12 px across, a soft round glow marker sits on it: warm white with a faint dark rim
// (it shows on a white ceiling and on a dark one), a few pixels, slightly see-through, the same size
// on screen however far away. It fades out as the head grows, so it never hides a model big enough to
// see; zoomed in close there is none. A picked light gets an accent-coloured ring instead.

export const MARKER_PX = 12;       // glow diameter on screen (px)
export const RING_PX = 18;         // a picked light's ring (px)
export const HIDE_FROM_PX = 12;    // head this wide on screen (px) or wider: no marker
export const FULL_BELOW_PX = 6;    // head narrower than this: marker at full strength
export const MARKER_OPACITY = 0.85;
export const CLOSE_PX = 44;        // double-click close-up: heads at least this wide (brief: 40 px+)

// Width of a light's head across (mm), from the catalogue: a linear light's length, otherwise the
// body's widest side seen from below (a Pan 26 mm, a Lotus bar its length).
export function headAcrossMm(found) {
  const v = found?.variant;
  if (!v) return 0;
  if (found.family.type === 'linear') return v.size.w;
  const b = v.bodySize || v.size;
  return v.bodySize ? Math.max(b.w, b.d) : b.d;
}

// Height of the head itself (mm): a pendant's body without its cable, else the catalogue height.
export function headTallMm(found) {
  const v = found?.variant;
  if (!v) return 0;
  if (v.bodySize) return v.bodySize.h;
  if (found.family.type === 'pendant' && Number.isFinite(v.dropMm)) return v.size.h - v.dropMm;
  return v.size.h;
}

// Pixels per metre at `depth` metres in front of a perspective camera, on a view `viewH` px tall.
export function pxPerMetre(fovDeg, depth, viewH) {
  return viewH / (2 * Math.max(depth, 1e-3) * Math.tan((fovDeg * Math.PI) / 360));
}

// How strong the marker is for a head `headPx` wide on screen: full when tiny, none at 12 px+.
export function markerOpacity(headPx, picked = false) {
  if (!(headPx < HIDE_FROM_PX)) return 0;
  const k = Math.min(1, (HIDE_FROM_PX - headPx) / (HIDE_FROM_PX - FULL_BELOW_PX));
  return (picked ? 1 : MARKER_OPACITY) * k;
}

// Camera distance at which a head `acrossMm` wide is `px` wide on screen.
export function closeDistance(fovDeg, viewH, acrossMm, px = CLOSE_PX) {
  return (acrossMm / 1000) * viewH / (2 * px * Math.tan((fovDeg * Math.PI) / 360));
}

const textures = new Map();
// The marker's picture (a canvas texture, made once per colour). `ring`: a picked light.
export function markerTexture(THREE, { ring = false, accent = '#bc603c' } = {}) {
  const key = ring ? `ring:${accent}` : 'glow';
  if (textures.has(key)) return textures.get(key);
  const n = 64, c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d'), r = n / 2;
  if (ring) {
    g.beginPath(); g.arc(r, r, r * 0.72, 0, Math.PI * 2);
    g.lineWidth = n * 0.16; g.strokeStyle = accent; g.stroke();
    g.beginPath(); g.arc(r, r, r * 0.3, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255, 246, 228, 0.95)'; g.fill();
  } else {
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0, 'rgba(255, 248, 232, 1)');
    grad.addColorStop(0.45, 'rgba(255, 240, 210, 0.95)');
    grad.addColorStop(0.62, 'rgba(255, 232, 196, 0.7)');
    grad.addColorStop(0.78, 'rgba(90, 70, 50, 0.35)');
    grad.addColorStop(1, 'rgba(90, 70, 50, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, n, n);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  textures.set(key, tex);
  return tex;
}

// A marker sprite for one light head. `acrossM`: the head's width (m). Not pickable; drawn over the
// head (depth-tested, so walls and furniture still hide it).
export function makeMarker(THREE, { acrossM, picked = false, accent } = {}) {
  const mat = new THREE.SpriteMaterial({ map: markerTexture(THREE, { ring: picked, accent }), transparent: true, depthWrite: false, toneMapped: false, opacity: 0 });
  mat.userData.shared = false;
  const s = new THREE.Sprite(mat);
  s.renderOrder = 9;
  s.raycast = () => {};
  s.userData.lightMarker = { acrossM, picked };
  return s;
}

// Each frame: keep the marker the same size on screen and fade it by how big the head now is.
// `viewH`: the 3D view's height in CSS px. Returns the head's width on screen (px).
export function updateMarker(THREE, camera, sprite, viewH, tmp = new THREE.Vector3()) {
  const m = sprite.userData.lightMarker;
  sprite.getWorldPosition(tmp).applyMatrix4(camera.matrixWorldInverse);
  const depth = -tmp.z;
  if (depth <= 0) { sprite.material.opacity = 0; return 0; }
  const ppm = pxPerMetre(camera.fov, depth, viewH);
  const headPx = m.acrossM * ppm;
  sprite.material.opacity = markerOpacity(headPx, m.picked);
  const s = (m.picked ? RING_PX : MARKER_PX) / ppm;
  sprite.scale.set(s, s, 1);
  return headPx;
}
