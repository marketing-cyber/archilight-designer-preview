// Three.js room: dollhouse cut-away (BackSide box), furniture, fittings, physically based lights,
// and direct editing — tap a fitting to select it, drag it along its surface. Dragging empty
// space orbits the camera.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { peakCandela, kelvinToRgb, clusterLights, groupAlong } from './calc.js';
import { iesFor } from './ies.js';
import { IES } from './ies-data.js';
import { iesSpot } from './ieslight.js';
import { footprint } from './beams.js';
import { gentleFrame } from './m7/view.js';
import { makeMarker, updateMarker, headAcrossMm, headTallMm, closeDistance } from './m7/markers.js';
import { decorById, lumensOf, WALL_FACES } from './decor.js';
import { productByHandle } from './plan.js';
import { decorModel, downlightModel, trackHeadModel, realModel, aimHead, hangHead, emittersOf } from './models.js';
import { GLB_HEADS } from './model-data.js';
import { buildShell, furnitureModel, contactShadow, backdrop, useStyle, plaster } from './interior.js';
import { wallFeatures } from './furniture.js';
import { endView, lookUpPose } from './camera.js';
import { washDepth, washPeak, washProfile, washAlong } from './wash.js';
import { trackMesh, lightMesh, railMesh, poseHead } from './m7/models3d.js';
import { curveAt } from './m7/curves.js';
import { pointOf, surfacePoint, lightHeightMm, runOf, linkedEnds } from './m7/layout.js';
import { TRACKS, variantByCode } from './m7/catalog.js';
import { standFacing, SOAR_BASES, soarByModel } from './m7/soar.js';
import { soarBody, POLE_MM } from './m7/soar3d.js';
import { lumensOf as m7Lumens } from './m7/light.js';

const EXPOSURE_K = 3.5;    // exposure = EXPOSURE_K / target lux (3.5: a little brighter, like IKEA's planner; day and night alike)
// Night is never black: a soft base fill, as if the room's own lights were dimmed low, so walls, floor
// and furniture read clearly and the M7 light pools still stand out. Picture only: the light-level
// estimate (calc.js) does not see these.
const NIGHT_FILL = 0.14;   // hemisphere fill with the lights on at night, × target lux
const EMPTY_FILL = 0.33;    // no lights chosen yet (or no window): the room's own lights on, soft and even
const OFF_FILL = 0.16;     // lights chosen but switched off: everything easy to see
const NOWIN_FILL = 0.21;    // same, in a room with no window (a corridor): its far end must not sink into the dark
const BOUNCE = 0.148;       // light bounced off walls and ceiling while the lights are on, × target lux
const BACKDROP = ['#ebebeb', '#d5d5d5']; // outside the room: light neutral grey, day and night
const WHITE_BALANCE = 0.37; // 0 = raw black-body colour, 1 = white; eyes adapt, so 3000K reads warm, not orange
const DAY_SKY = 1.24;        // daylight hemisphere, × target lux
const DAY_SUN = 1.02;        // daylight directional, × target lux. With DAY_SKY: after DAY_ADAPT, clearly brighter than night
const DAY_ADAPT = 2.02;      // by day the eye adapts: exposure ÷ this, so lamps read as on but not glaring
const STONE_CAP = 0.55;    // alabaster: a soft glow that keeps its veining (it is lit through the stone, not a bare LED)
const GLOW_CAP = 2.2;      // brightest glow, in display units after exposure (keeps a warm tint, not flat white)
const MAX_DECOR_LIGHTS = 10; // beyond this, extra decorative fittings glow but cast no light (GPU limits)
const ACCENT = 0xb08d57; // gold: end dots and handles, as the panel's selection colour
const BEAM_LINE = 0x7a746a; // warm mid grey: beam coverage outlines, readable on pale walls and oak (not tone-mapped)
const MIN_PICK = 0.18;     // smallest tap target, metres
// A pickable's ref is the one asked for (an end handle only when its end matches, if one is given).
const same = (a, ref) => a.type === ref.type && a.id === ref.id && (ref.end === undefined || ref.type !== 'track-end' || a.end === ref.end);
const GHOST_OK = 0xb08d57;  // where a dragged thing will land (gold, the selection colour)
const GHOST_BAD = 0xc8352b; // it cannot go there
const CEILING = '#f2f1ed';  // matt white paint
const CEILING_FILL = 0.24;  // light reaching the ceiling from the lit room below (uplight bounce), × target lux;
                           // shown as the ceiling's own glow (emissive), so no light shines up onto the
                           // undersides of furniture, cushions and rugs
const FINISH_ENV = 0.55;   // tracks and light bodies see a soft neutral room, in display units, so their
                           // finish reads true (black is black, white is white) at any light level
const COVE_FILL = 0.1;     // share of the strip's flux shown as direct light on the floor (the wash shows the wall)
const M7_LIGHTS = 8;       // most spotlights the M7 lights are drawn with (neighbours share one beyond that)
// M7 surfaces: the direction from the room toward the surface a track is fixed to (the model's +Z).
const TOWARD = {
  ceiling: [0, 1, 0], 'wall-n': [0, 0, -1], 'wall-s': [0, 0, 1], 'wall-w': [-1, 0, 0], 'wall-e': [1, 0, 0],
};

// Wall faces: rotation that turns a model's +z toward the room, and which side the camera must be on to see it.
const WALL = {
  n: { rotY: 0 }, s: { rotY: Math.PI }, w: { rotY: Math.PI / 2 }, e: { rotY: -Math.PI / 2 },
};

// A soft round glow (white at the middle, fading to nothing), for lens halos and light pools.
// Additive: black adds nothing, so the colour itself fades out.
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, '#fff'); r.addColorStop(0.18, 'rgb(205,205,205)'); r.addColorStop(0.45, 'rgb(90,90,90)');
  r.addColorStop(0.75, 'rgb(22,22,22)'); r.addColorStop(1, '#000');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}
// The ceiling's light falls off toward the walls and is least in the corners (as bounced light does).
let ceilTex = null;
function ceilingShade() {
  if (ceilTex) return ceilTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 8, 64, 64, 92);
  r.addColorStop(0, '#fff'); r.addColorStop(0.5, 'rgb(225,225,225)'); r.addColorStop(1, 'rgb(135,135,135)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  ceilTex = new THREE.CanvasTexture(c);
  return ceilTex;
}
const HALO = 0.31;     // a lit lens's halo, display brightness at its middle
const HALO_SIZE = 2.6;  // halo across, × the head's size (at least 6 cm)

const ROOM_FOV = 34, UP_FOV = 60;  // a person's wide view when standing in the room
const UP_EYE = 1.5, UP_FOV_MAX = 85; // Look up: eye height (m); the widest view it widens to

// Mouse pointer over the room when a drag turns it: a round arrow (falls back to all-scroll).
const ROTATE_CURSOR = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'%3E%3Cg fill='none' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M22 14a8 8 0 1 1-2.6-5.9' stroke='white' stroke-width='5'/%3E%3Cpath d='M20.5 3.5v5h-5' stroke='white' stroke-width='5'/%3E%3Cpath d='M22 14a8 8 0 1 1-2.6-5.9' stroke='%231b1b1b' stroke-width='2'/%3E%3Cpath d='M20.5 3.5v5h-5' stroke='%231b1b1b' stroke-width='2'/%3E%3Ccircle cx='14' cy='14' r='1.6' fill='%231b1b1b' stroke='white' stroke-width='1'/%3E%3C/g%3E%3C/svg%3E\") 14 14, all-scroll";

export class View3D {
  constructor(host, handlers = {}) {
    this.host = host;
    this.on = handlers;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Shadows for daylight and for the projected IES profiles.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Shadows don't depend on the camera: render them only after the scene changes (rebuild).
    this.renderer.shadowMap.autoUpdate = false;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.cursor = ROTATE_CURSOR;
    this.scene = new THREE.Scene();
    this.scene.background = backdrop(...BACKDROP);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 300);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    // The wheel (or pinch) zooms toward what is under the pointer, so getting close to a light is one
    // gesture, not zoom + turn + slide. Turning is a little slower, so a flick does not throw the view.
    this.controls.zoomToCursor = true;
    this.controls.rotateSpeed = 0.7;
    // Once the customer turns the view, a resize keeps their view; until then it re-fits the room.
    this.userMoved = false;
    this.mode = 'room';
    this.controls.addEventListener('start', () => { this.userMoved = true; this.tween = null; this.turning = true; });
    this.controls.addEventListener('end', () => { this.turning = false; this.endAt = performance.now(); });
    // `moving`: the user is turning, panning or zooming the view (or it is still gliding or settling).
    // The item toolbar hides meanwhile and comes back, re-placed, when the view stops.
    this.turning = false;
    this.moving = false;
    this.stillSince = 0;
    this.endAt = 0;
    this.lightMarkers = [];
    this.tween = null;
    RectAreaLightUniformsLib.init();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.finishEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.staticRoot = new THREE.Group();
    this.root = new THREE.Group();
    this.scene.add(this.staticRoot, this.root);
    this.input = null;
    // Brightness of each layer (0–1), set by the lighting scene and the layer switches.
    this.light = { cct: null, day: false, levels: { ambient: 1, task: 1, accent: 1, decor: 1 } };
    this.roomKey = '';
    this.staticKey = '';
    this.selected = null;
    this.pickables = [];
    this.lightMarkers = [];
    this.tops = [];
    this.raycaster = new THREE.Raycaster();
    this.beamLabel = document.createElement('div');
    this.beamLabel.className = 'beam-label';
    this.beamLabel.hidden = true;
    host.appendChild(this.beamLabel);
    // Shown when most of the room is out of view: one tap brings the whole room back.
    this.centreChip = document.createElement('button');
    this.centreChip.type = 'button';
    this.centreChip.className = 'centre-chip';
    this.centreChip.textContent = 'Centre';
    this.centreChip.hidden = true;
    this.centreChip.addEventListener('click', () => this.resetView({ ease: true }));
    host.appendChild(this.centreChip);
    this.frameNo = 0;
    this.bindPointer();
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.paused = false;
    // The drawing buffer is preserved. Idle phones need no more WebGL frames
    // until the camera or scene changes. Keep the DOM controls responsive.
    const lastEye = new THREE.Vector3(), lastRotation = new THREE.Quaternion();
    this.renderer.domElement.addEventListener('webglcontextrestored', () => { this.dirty = true; });
    const tick = () => {
      requestAnimationFrame(tick);
      if (this.paused) return; // hidden behind "My room photo": no GPU work
      this.stepTween();
      this.controls.update();
      this.keepInRoom();
      this.watchMoving();
      // (Not while the picked item's toolbar shows: on a phone they would overlap.)
      if (++this.frameNo % 15 === 0) this.centreChip.hidden = Boolean(this.tween) || !this.input || Boolean(this.on.toolsShown?.()) || this.mode === 'up' || this.roomInView() >= 1 / 3;
      if (this.dirty || lastEye.distanceToSquared(this.camera.position) > 1e-12
          || 1 - Math.abs(lastRotation.dot(this.camera.quaternion)) > 1e-12) {
        this.hideNearWalls();
        this.updateMarkers();
        this.renderer.render(this.scene, this.camera);
        this.placeBeamLabel();
        lastEye.copy(this.camera.position);
        lastRotation.copy(this.camera.quaternion);
        this.dirty = false;
      }
      this.on.onFrame?.();
    };
    tick();
  }

  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.dirty = true;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Phones: a finger moving up or down scrolls the page; sideways (or two fingers) turns the room.
    // (OrbitControls sets touch-action none on the canvas, so this is set here, after it.)
    this.renderer.domElement.style.touchAction = window.matchMedia('(max-width: 760px)').matches ? 'pan-y' : 'none';
    if (this.input && !this.userMoved) this.resetView();
  }

  update(input, light) {
    this.input = input;
    if (light) this.light = { ...this.light, ...light };
    this.rebuild();
  }

  setLight(light) {
    this.light = { ...this.light, ...light };
    this.rebuild();
  }

  select(ref) {
    this.selected = ref;
    this.rebuild();
  }

  // `ease`: glide there (the Centre button, a double click on the background) instead of jumping (a new room, a resize).
  // The whole room in the current view mode: 'room' (from the front, raised, like a dollhouse) or
  // 'top' (straight down onto the ceiling plan).
  resetView({ ease = false } = {}) {
    const { length: L, width: W, height: H } = this.input.room;
    const from = ease && this.pose();
    this.setFov(this.mode === 'up' ? UP_FOV : ROOM_FOV);
    this.controls.minPolarAngle = 0;
    if (this.mode === 'up') this.frameUp();
    else if (this.mode === 'top') this.frameTop(L, W, H);
    else this.frame(L, W, H);
    if (from) this.glide(from, this.pose());
  }

  // Move on: a left drag (one finger) slides the room and a right drag (Shift + drag) turns it.
  // Off: the usual way round. Either way the room stays in view (keepInRoom).
  setMoveMode(on) {
    const c = this.controls;
    this.moveMode = Boolean(on);
    c.mouseButtons.LEFT = on ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    c.mouseButtons.RIGHT = on ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    c.touches.ONE = on ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    this.renderer.domElement.style.cursor = this.idleCursor();
  }

  // Before the room is turned: the point it turns round moves along the line of sight (so the
  // picture does not jump) to the depth of the picked track or light, else to the middle of the room
  // along that line. The view then swings round what you are looking at instead of a far point.
  settlePivot() {
    if (this.mode === 'up' || this.tween || !this.input) return;
    const cam = this.camera.position, t = this.controls.target;
    const fwd = t.clone().sub(cam);
    if (fwd.lengthSq() < 1e-8) return;
    fwd.normalize();
    let d = null;
    const sel = this.selected;
    if (sel) {
      const box = new THREE.Box3();
      for (const p of this.pickables) {
        const r = p.userData.ref;
        if (r.type === sel.type && r.id === sel.id) box.expandByObject(p.userData.obj || p);
      }
      if (!box.isEmpty()) {
        const c = box.getCenter(new THREE.Vector3());
        const along = c.sub(cam).dot(fwd);
        // Only when the item is roughly ahead (within about 35 degrees of the middle of the view).
        if (along > 0.3 && c.clone().addScaledVector(fwd, -along).length() < along * 0.7) d = along;
      }
    }
    if (d === null) {
      const { length: L, width: W, height: H } = this.input.room;
      const box = new THREE.Box3(new THREE.Vector3(-L / 2, 0, -W / 2), new THREE.Vector3(L / 2, H, W / 2));
      const ray = new THREE.Ray(cam.clone(), fwd);
      const enter = box.containsPoint(cam) ? cam.clone() : ray.intersectBox(box, new THREE.Vector3());
      const back = new THREE.Ray(cam.clone().addScaledVector(fwd, 1000), fwd.clone().negate()).intersectBox(box, new THREE.Vector3());
      if (enter && back) d = (enter.distanceTo(cam) + back.distanceTo(cam)) / 2;
    }
    if (!(d > 0.3)) return;
    const next = cam.clone().addScaledVector(fwd, d);
    if (next.distanceTo(t) < 0.05) return;
    t.copy(next);
    this.lastTarget = t.clone();
    this.controls.update();
  }

  // The mouse pointer says what a drag does: turn the room (round arrow), slide it (four arrows),
  // or pick up a track or light (open hand, closed while dragging).
  idleCursor() { return this.moveMode ? 'move' : ROTATE_CURSOR; }

  setMode(mode, { ease = true } = {}) {
    this.mode = ['top', 'up'].includes(mode) ? mode : 'room';
    if (this.input) this.resetView({ ease: ease && this.mode !== 'up' && this.camera.fov === ROOM_FOV });
  }

  setFov(fov) {
    if (this.camera.fov === fov) return;
    this.dirty = true;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  // Look up: standing in the room at eye height, looking up at the lights (the middle of all the
  // heads, else of the tracks, else the ceiling's middle), as a customer would see them. Dragging
  // walks round under them, always looking up; the wheel and + / - step nearer or further.
  frameUp() {
    this.tween = null;
    const { length: L, width: W, height: H } = this.input.room;
    // All the tracks and lights in view: step back (up to just inside the near wall) until the nearest
    // and furthest of them fit the picture, widening the view (up to UP_FOV_MAX) when they still do
    // not, then look up at their middle.
    const box = new THREE.Box3();
    for (const p of this.pickables) if (['track', 'light'].includes(p.userData.ref.type)) box.expandByObject(p);
    if (box.isEmpty()) box.set(new THREE.Vector3(-1, H, -1), new THREE.Vector3(1, H, 1));
    const top = Math.min(H, box.max.y), rise = Math.max(0.4, top - UP_EYE);
    const halfV = (UP_FOV * Math.PI) / 360, halfW = Math.atan(Math.tan(halfV) * (this.camera.aspect || 1.5));
    const fitV = 2 * halfV * 0.8, fitW = halfW * 0.85, cx = (box.min.x + box.max.x) / 2;
    const halfSpan = (box.max.x - box.min.x) / 2 + 0.2;
    let z = box.max.z + 0.3;
    const wall = W / 2 - 0.15;
    for (; z < wall; z += 0.1) {
      const near = Math.atan2(rise, z - box.max.z), far = Math.atan2(rise, z - box.min.z);
      if (near - far <= fitV && Math.atan2(halfSpan, z - box.max.z) <= fitW) break;
    }
    z = Math.min(z, wall);
    const near = Math.atan2(rise, Math.max(0.05, z - box.max.z)), far = Math.atan2(rise, z - box.min.z), pitch = (near + far) / 2;
    const needV = (near - far) / 0.8, aspect = this.camera.aspect || 1.5;
    const needW = 2 * Math.atan(Math.tan(Math.atan2(halfSpan, Math.max(0.3, z - (box.min.z + box.max.z) / 2)) / 0.85) / aspect);
    this.setFov(Math.min(UP_FOV_MAX, Math.max(UP_FOV, (Math.max(needV, needW) * 180) / Math.PI)));
    const eye = new THREE.Vector3(Math.min(L / 2 - 0.3, Math.max(-L / 2 + 0.3, cx)), UP_EYE, z);
    const target = eye.clone().add(new THREE.Vector3(0, Math.sin(pitch), -Math.cos(pitch)).multiplyScalar(rise / Math.sin(pitch)));
    this.camera.position.copy(eye);
    this.controls.target.copy(target);
    this.lastTarget = null;
    const d = eye.distanceTo(target);
    this.controls.minDistance = Math.min(0.3, d * 0.3);
    this.controls.maxDistance = Math.max(d * 2, d + 1);
    // Free to look from almost level (about 5 degrees up) to almost straight up (about 85 degrees).
    this.controls.minPolarAngle = Math.PI * 0.53;
    this.controls.maxPolarAngle = Math.PI * 0.97;
    this.controls.update();
    this.userMoved = false;
  }

  // Top view: looking straight down, the whole floor plan in view; the ceiling is see-through
  // from above, so the tracks and lights read as a plan.
  frameTop(L, W, H) {
    this.tween = null;
    const target = new THREE.Vector3(0, 0, 0);
    const dir = new THREE.Vector3(0, 1, 0.02).normalize();
    const dist = this.fitDistance(target, dir, L, W, H) * 1.04;
    this.camera.position.copy(target).addScaledVector(dir, dist);
    this.controls.target.copy(target);
    this.lastTarget = null;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.maxDistance = dist * 1.6;
    this.controls.minDistance = 0.3;
    this.controls.update();
    this.userMoved = false;
  }

  // The + / - buttons: a step nearer or further along the view line, within the zoom limits.
  zoomBy(factor) {
    const p = this.pose();
    const d = p.eye.distanceTo(p.target);
    const next = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, d * factor));
    if (Math.abs(next - d) < 1e-3) return;
    const eye = p.target.clone().add(p.eye.clone().sub(p.target).multiplyScalar(next / d));
    this.glide(p, { eye, target: p.target.clone() }, 300);
    this.userMoved = true;
  }

  pose() { return { eye: this.camera.position.clone(), target: this.controls.target.clone() }; }

  // The view counts as moving while the user turns it, while it glides, and until it has settled
  // (OrbitControls damping lets it drift on after the mouse or finger lets go): under 2 mm a frame,
  // or 0.8 s after letting go at the latest.
  watchMoving() {
    const now = performance.now(), p = this.pose(), last = this.lastPose;
    const drift = last ? p.eye.distanceTo(last.eye) + p.target.distanceTo(last.target) : 0;
    this.lastPose = p;
    if (this.turning || this.tween || (drift > 2e-3 && now - this.endAt < 800)) this.stillSince = now;
    this.moving = now - this.stillSince < 150;
  }

  // Tiny-light markers (js/m7/markers.js): same size on screen, fading as the heads grow.
  updateMarkers() {
    if (!this.lightMarkers.length) return;
    const h = this.renderer.domElement.clientHeight || 1, v = new THREE.Vector3();
    this.camera.updateMatrixWorld();
    for (const s of this.lightMarkers) updateMarker(THREE, this.camera, s, h, v);
  }

  // Double-click or double-tap on a track or light: ease in close, in the same viewing direction, so
  // its heads are 40 px+ across. On a light: that light in the middle; on a track: the light nearest
  // the clicked point (the track's middle when it has none). The only time a pick moves the view.
  closeUp(ref, at = null) {
    const M = this.input?.m7;
    if (!M) return false;
    const trackId = ref.type === 'light' ? M.lights.find((l) => l.id === ref.id)?.track : ref.id;
    const t = M.tracks.find((x) => x.id === trackId);
    if (!t) return false;
    const heads = this.lightMarkers.filter((s) => s.userData.track === trackId);
    let aim = null, across = 0.026;
    const pick = ref.type === 'light' ? heads.find((s) => s.userData.light === ref.id)
      : at && heads.length ? heads.reduce((a, b) => (a.position.distanceTo(at) <= b.position.distanceTo(at) ? a : b)) : heads[0];
    if (pick) { aim = pick.position.clone(); across = pick.userData.lightMarker.acrossM; }
    else {
      const proxy = this.pickables.find((p) => p.userData.ref.type === 'track' && p.userData.ref.id === trackId);
      if (!proxy) return false;
      aim = at ? at.clone() : proxy.position.clone();
    }
    const h = this.renderer.domElement.clientHeight || 600;
    // A phone's short view needs to come nearer than the usual 0.3 m zoom limit; it lasts until Centre.
    const dist = Math.max(0.15, Math.min(2.5, closeDistance(this.camera.fov, h, across * 1000)));
    this.controls.minDistance = Math.min(0.3, dist * 0.9);
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    // From above a ceiling rail the adapter hides the optics. Drop just below
    // the head on close-up, keeping the same side of the room in view.
    if (pick && t.surface === 'ceiling' && dir.y < 0.38) {
      dir.y = 0;
      if (dir.lengthSq() < 0.001) dir.z = -1;
      dir.normalize();
      dir.y = 0.7;
      dir.normalize();
    }
    const to = { eye: aim.clone().addScaledVector(dir, -dist), target: aim };
    this.controls.maxPolarAngle = Math.PI * 0.9;
    this.glide(this.pose(), to, 900);
    this.userMoved = true;
    return true;
  }

  // The point the view turns about stays in the room: panning stops once it is past the middle
  // 60 % of the floor plan (so the room never ends up in a corner of the view), and never leaves the
  // room box. The camera moves with it, so the view does not turn. A point already further out (a
  // track by a wall framed by focusTrack) is not pulled in, it just cannot go further.
  keepInRoom() {
    if (!this.input) return;
    const { length: L, width: W, height: H } = this.input.room;
    const t = this.controls.target, p = this.lastTarget || t.clone();
    const hold = (v, prev, half, soft) => {
      const lim = Math.min(half, Math.max(soft, Math.abs(prev)));
      return Math.min(lim, Math.max(-lim, v));
    };
    const x = this.tween ? Math.min(L / 2, Math.max(-L / 2, t.x)) : hold(t.x, p.x, L / 2, L * 0.3);
    const z = this.tween ? Math.min(W / 2, Math.max(-W / 2, t.z)) : hold(t.z, p.z, W / 2, W * 0.3);
    const y = Math.min(H, Math.max(0, t.y));
    if (x !== t.x || y !== t.y || z !== t.z) {
      const d = new THREE.Vector3(x - t.x, y - t.y, z - t.z);
      t.add(d);
      this.camera.position.add(d);
    }
    this.lastTarget = t.clone();
  }

  // Share of the room in view (0 to 1): points through the room box that land on the screen.
  roomInView() {
    const { length: L, width: W, height: H } = this.input.room;
    const p = new THREE.Vector3();
    let seen = 0, n = 0;
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 5; k++) {
      p.set((i / 4 - 0.5) * L, (j / 3) * H, (k / 4 - 0.5) * W);
      const ahead = p.clone().sub(this.camera.position).dot(this.camera.getWorldDirection(new THREE.Vector3())) > 0;
      p.project(this.camera);
      n++;
      if (ahead && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1) seen++;
    }
    return seen / n;
  }

  // Move the camera from one pose to another over about 0.7 s (ease in and out). Turning the view
  // with the mouse or a finger stops it where it is.
  glide(from, to, ms = 700) {
    this.camera.position.copy(from.eye);
    this.controls.target.copy(from.target);
    if (from.eye.distanceTo(to.eye) + from.target.distanceTo(to.target) < 1e-3) { this.tween = null; return; }
    this.tween = { from, to, t0: performance.now(), ms };
  }

  stepTween() {
    const tw = this.tween;
    if (!tw) return;
    const k = Math.min(1, (performance.now() - tw.t0) / tw.ms);
    const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    this.camera.position.lerpVectors(tw.from.eye, tw.to.eye, e);
    this.controls.target.lerpVectors(tw.from.target, tw.to.target, e);
    if (k >= 1) this.tween = null;
  }

  // Bring one track and its lights into view, calmly (js/m7/view.js gentleFrame): nothing moves when
  // it is already on screen; otherwise the view slides (and with `zoom`, moves nearer to lights too
  // small to see) without turning to another side of the room. Centre shows the whole room.
  // `zoom` 'look' (a track just added): glide down to standing height and look up at its whole run
  // (camera.js lookUpPose), so the track, the ceiling and the wall below it show; returns which look
  // was used ('corner' or 'near').
  // `free`: the part of the view not covered by a card ({x0, x1, y0, y1}, -1 to 1 each way).
  focusTrack(id, free = null, zoom = false) {
    const M = this.input?.m7, t = M?.tracks.find((x) => x.id === id);
    if (!t) return false;
    // 'run' (a track just added): its whole run in view, calmly (no zoom), so the room stays round it.
    const ids = new Set(zoom === 'look' || zoom === 'run' ? runOf(M, id) : [id]);
    ids.add(id);
    const box = new THREE.Box3();
    for (const p of this.pickables) {
      const r = p.userData.ref;
      const mine = (r.type === 'track' && ids.has(r.id)) || (r.type === 'light' && M.lights.some((l) => l.id === r.id && ids.has(l.track)));
      if (mine) box.union(new THREE.Box3().setFromObject(p.userData.obj));
    }
    if (box.isEmpty()) return false;
    const pts = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
    let pose, look = null;
    if (zoom === 'look' && t.surface !== 'stand') {
      // On the ceiling when any piece of the run is; otherwise face the wall of the added piece.
      const run = M.tracks.filter((x) => ids.has(x.id));
      const onCeiling = run.some((x) => x.surface === 'ceiling');
      const wall = onCeiling ? null : TOWARD[t.surface];
      const c = this.camera.position;
      // The run's piece ends: shared with another piece (a joint) or not (a round end).
      const tips = run.flatMap((x) => { const fr = this.m7Frame(M, x); return [fr.a, fr.b]; });
      const shared = tips.map((p) => tips.filter((q) => q.distanceTo(p) < 0.05).length > 1);
      const xyz = (p) => [p.x, p.y, p.z];
      const ends = tips.filter((p, i) => !shared[i]).map(xyz), joints = tips.filter((p, i) => shared[i]).map(xyz);
      const v = lookUpPose(this.input.room, pts.map(xyz), {
        aspect: Math.max(0.2, this.camera.aspect), fov: this.camera.fov, from: xyz(c), wall, free, ends, joints,
        downWall: onCeiling && run.some((x) => x.surface !== 'ceiling'), // ceiling to wall: the near look
      });
      look = v.kind;
      pose = { eye: new THREE.Vector3(...v.eye), target: new THREE.Vector3(...v.target) };
    } else pose = gentleFrame(THREE, this.camera, this.controls.target, pts, { free, zoom: zoom === 'run' ? false : zoom });
    if (!pose) return false;
    // Looking up at a ceiling track: let the view go below the target while framed.
    this.controls.maxPolarAngle = Math.PI * 0.9;
    this.glide(this.pose(), pose, 900);
    this.userMoved = true;
    return look || true;
  }

  frame(L, W, H) {
    this.tween = null;
    let target, dist;
    const canvas = this.renderer.domElement;
    const phone = canvas.clientWidth < 600 && canvas.clientHeight > 220;
    const verticalFill = phone ? 0.8 : 0.88;
    if (this.input?.front === 'e') {
      // A corridor: a three-quarter view from its open end, a little to one side, looking down
      // its length; as close as it can be with the whole corridor in view (see camera.js).
      const v = endView(L, W, H, Math.max(0.2, this.camera.aspect), this.camera.fov, verticalFill - 0.1, 0.72);
      target = new THREE.Vector3(...v.target);
      this.camera.position.set(...v.eye);
      dist = this.camera.position.distanceTo(target);
    } else {
      // Look slightly across the furniture. Centre the projected silhouette, including
      // the slab, so a narrow viewport doesn't cut off the nearer corner.
      const yaw = Math.min(0.172, L / (6 * Math.max(W, H)));
      const slope = 0.235 + THREE.MathUtils.smoothstep(L, 5, 9) * 0.15;
      const dir = new THREE.Vector3(yaw, slope + Math.min(0.12, W / L * 0.09), 1).normalize();
      const right = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
      const up = dir.clone().cross(right);
      target = new THREE.Vector3(0, H / 2 - 0.06, 0);
      for (let i = 0; i < 4; i++) {
        dist = this.fitDistance(target, dir, L + 0.18, W + 0.18, H, verticalFill) * 1.045;
        const bounds = new THREE.Box2();
        for (const x of [-L / 2, L / 2]) for (const y of [-0.12, H]) for (const z of [-W / 2, W / 2]) {
          const v = new THREE.Vector3(x, y, z).sub(target);
          bounds.expandByPoint(new THREE.Vector2(v.dot(right), v.dot(up)).divideScalar(dist - v.dot(dir)));
        }
        const mid = bounds.getCenter(new THREE.Vector2());
        target.addScaledVector(right, mid.x * dist * 0.8).addScaledVector(up, mid.y * dist * 0.8);
      }
      this.camera.position.copy(target).addScaledVector(dir, dist);
    }
    // The view toolbar overlays the lower edge. Keep the floor in the clear.
    if (phone) {
      const rise = dist * Math.tan(this.camera.fov * Math.PI / 360) * 0.094;
      this.camera.position.y -= rise;
      target.y -= rise;
    }
    this.controls.target.copy(target);
    this.lastTarget = null; // a new starting point, not a pan
    this.controls.maxPolarAngle = Math.PI * 0.49;
    // Zoom out only so far that the room stays a good size; zoom in to about a light's length.
    this.controls.maxDistance = dist * 1.6;
    this.controls.minDistance = 0.3;
    this.controls.update();
    this.userMoved = false;
  }

  // The strip's wash on one wall: a thin additive sheet just in front of the wall, from the ceiling
  // down to washDepth below the strip, its brightness from wash.js in vertex colours. It needs no
  // light or texture unit, so it fits the low-end GPU budget (iesBudget) in every room.
  washMesh(face, len, H, color, peak) {
    const top = H, strip = H - 0.12, depth = washDepth(H), h = top - (strip - depth);
    const geo = new THREE.PlaneGeometry(len, h, Math.max(2, Math.ceil(len / 0.05)), 32);
    // Lit plaster reads near white with a hint of the light's colour (added light, not paint).
    const tint = color.clone().lerp(new THREE.Color(1, 1, 1), 0.6);
    const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + h / 2 + (strip - depth); // height above the floor
      const v = peak * washProfile(strip - y, depth) * washAlong(pos.getX(i) + len / 2, len);
      cols[i * 3] = tint.r * v; cols[i * 3 + 1] = tint.g * v; cols[i * 3 + 2] = tint.b * v;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const sheet = new THREE.Mesh(geo, mat);
    sheet.position.set(0, (strip - depth) + h / 2, 0.003);
    sheet.raycast = () => {}; // never in the way of picking or dragging
    const g = new THREE.Group();
    g.rotation.y = WALL[face].rotY;
    g.add(sheet);
    g.userData.face = face;
    return g;
  }

  // Puts the camera at `eye` looking at `target` (world metres, as in at()): for screenshot checks.
  look(eye, target) {
    this.camera.position.set(...eye);
    this.controls.target.set(...target);
    this.lastTarget = null;
    this.controls.update();
    this.userMoved = true;
  }

  // Camera distance along `dir` (target → camera) at which every corner of the room box is in view.
  fitDistance(target, dir, L, W, H, verticalFill = 1) {
    const forward = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    const tanV = Math.tan((this.camera.fov * Math.PI) / 360);
    const tanH = tanV * Math.max(0.2, this.camera.aspect);
    let d = 0.5;
    for (const x of [-L / 2, L / 2]) for (const y of [0, H]) for (const z of [-W / 2, W / 2]) {
      const v = new THREE.Vector3(x, y, z).sub(target);
      const depth = v.dot(dir);
      d = Math.max(d, depth + Math.abs(v.dot(right)) / tanH, depth + Math.abs(v.dot(up)) / (tanV * verticalFill));
    }
    return d;
  }

  // plan (x, y) + height → world
  at(x, y, z) {
    const { length: L, width: W } = this.input.room;
    return new THREE.Vector3(x - L / 2, z, y - W / 2);
  }

  toPlan(v) {
    const { length: L, width: W } = this.input.room;
    return { x: v.x + L / 2, y: v.z + W / 2, z: v.y };
  }

  spot(pos, target, l, color, dim) {
    const angle = Math.min(Math.PI / 2.2, ((l.beam * Math.PI) / 360) * 1.6);
    const s = new THREE.SpotLight(color, peakCandela(l.lm, l.beam) * dim, 0, angle, 0.7, 2);
    s.position.copy(pos);
    s.target.position.copy(target);
    this.root.add(s, s.target);
    return s;
  }

  // Glow strength for a lit surface of `lumens` spread over `area` m², capped so it keeps its colour.
  glowFor(lumens, area, level, cap = GLOW_CAP) {
    if (!level) return 0;
    const luminance = lumens / (Math.PI * Math.max(area, 1e-4));
    return Math.min(luminance, cap / this.renderer.toneMappingExposure) * level;
  }

  lightUp(obj, color, intensity) {
    obj.traverse((o) => {
      for (const m of [].concat(o.material || [])) {
        if (!m.userData.glow) continue;
        m.emissive = color.clone();
        m.emissiveIntensity = m.userData.stone ? intensity * STONE_CAP / GLOW_CAP
          : m.userData.opal ? intensity * 0.42 : intensity;
        // Lit alabaster shows its own glow; it barely reflects the lamp inside it (no blown-out face).
        if (m.userData.stone) m.color.set(m.userData.base).multiplyScalar(intensity > 0 ? 0.25 : 1);
      }
    });
  }

  addPickable(obj, ref, face = null) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3()).max(new THREE.Vector3(MIN_PICK, MIN_PICK, MIN_PICK));
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial());
    proxy.visible = false;
    proxy.position.copy(box.getCenter(new THREE.Vector3()));
    proxy.userData.ref = ref;
    proxy.userData.obj = obj;
    proxy.userData.face = face;
    this.root.add(proxy);
    this.pickables.push(proxy);
    // The picked item; a picked track's whole run (its joined pieces are one track).
    const picked = this.selected && this.selected.type === ref.type && this.selected.id === ref.id;
    // A picked track's pieces and curves share one outline (drawn once the whole run is in: drawM7).
    if (ref.type === 'track' && this.selRun?.has(ref.id) && this.runBox) this.runBox.union(box);
    else if (picked || (ref.type === 'track' && this.selRun?.has(ref.id))) {
      const helper = new THREE.Box3Helper(box.expandByScalar(0.02), ACCENT);
      this.root.add(helper);
    }
  }

  disposeGroup(g) {
    g.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (!o.geometry?.userData.shared) o.geometry?.dispose();
      [].concat(o.material || []).forEach((m) => { if (!m.userData.shared) m.dispose(); });
      if (o.isLight) o.shadow?.dispose?.();
    });
    g.clear();
  }

  buildStatic() {
    const inp = this.input;
    this.disposeGroup(this.staticRoot);
    this.tops = [];
    useStyle(inp.roomType);
    this.scene.background = backdrop(...BACKDROP);
    const shell = buildShell(inp.room, wallFeatures(inp.roomType, inp.room, inp.furniture));
    this.walls = shell.walls;
    this.glass = shell.glass;
    this.staticRoot.add(shell.root);
    // The ceiling: faces down only, so the dollhouse view from above looks straight through it.
    const { length: RL, width: RW, height: RH } = inp.room;
    this.ceilingMat = new THREE.MeshStandardMaterial({ color: CEILING, roughness: 0.95, map: plaster(), emissiveMap: ceilingShade() });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(RL, RW), this.ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = RH;
    ceiling.userData.ceiling = true;
    this.staticRoot.add(ceiling);
    const rug = inp.furniture.find((f) => f.kind === 'rug');
    const pieces = new Map();
    inp.furniture.forEach((f, i) => {
      // Repeat dining sets and workstations without rebuilding their buffers.
      const repeat = ['chair', 'stool', 'task-chair', 'desk', 'cafe-table'].includes(f.kind);
      const key = repeat && [f.kind, f.w, f.h, f.d, f.back].join('/');
      const g = pieces.get(key)?.clone() || furnitureModel(f, inp.room, i + 1);
      if (repeat && !pieces.has(key)) pieces.set(key, g);
      g.userData.piece = f;
      g.rotation.y = f.yaw || 0;
      g.position.copy(this.at(f.x, f.y, 0));
      this.staticRoot.add(g);
      if (f.kind !== 'rug') {
        const sh = contactShadow(f);
        if (rug && Math.abs(f.x - rug.x) < rug.w / 2 && Math.abs(f.y - rug.y) < rug.d / 2) sh.position.y += 0.012;
        sh.position.x = g.position.x;
        sh.position.z = g.position.z;
        this.staticRoot.add(sh);
      }
      g.traverse((o) => { if (o.userData.top) this.tops.push(o); if (o.isMesh && f.kind !== 'rug') o.castShadow = true; });
    });
    this.staticRoot.updateMatrixWorld(true);
    // Batch the repeated parts of dining sets and workstations in room space.
    // Keep original bounds and raycastable tops for measuring and placing items.
    const batches = new Map();
    for (const g of this.staticRoot.children) {
      if (!g.userData.piece) continue;
      g.traverse((m) => {
        if (!m.isMesh || m.isInstancedMesh) return;
        const key = m.geometry.id + '/' + m.material.id;
        if (!batches.has(key)) batches.set(key, []);
        batches.get(key).push(m);
      });
    }
    for (const group of batches.values()) {
      if (group.length < 2) continue;
      const first = group[0];
      const batch = new THREE.InstancedMesh(first.geometry, first.material, group.length);
      group.forEach((m, i) => {
        batch.setMatrixAt(i, m.matrixWorld);
        m.visible = false;
      });
      batch.castShadow = first.castShadow;
      this.staticRoot.add(batch);
    }
    this.staticRoot.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  }

  // Hide each wall the camera is behind, so the room stays open like a model.
  hideNearWalls() {
    if (!this.walls || !this.input) return;
    const { length: L, width: W } = this.input.room;
    const c = this.camera.position;
    this.walls.n.visible = c.z > -W / 2;
    this.walls.s.visible = c.z < W / 2;
    this.walls.w.visible = c.x > -L / 2;
    this.walls.e.visible = c.x < L / 2;
    for (const s of this.coveStrips || []) s.visible = this.walls[s.userData.face].visible;
    for (const s of this.wallItems || []) s.visible = this.walls[s.userData.face].visible;
  }

  rebuild() {
    const inp = this.input;
    if (!inp) return;
    const { length: L, width: W, height: H } = inp.room;
    const key = `${L}x${W}x${H}`;
    if (`${inp.front}|${key}` !== this.roomKey) { this.roomKey = `${inp.front}|${key}`; this.resetView(); }
    const staticKey = `${inp.roomType}|${key}`;
    if (staticKey !== this.staticKey) { this.staticKey = staticKey; this.buildStatic(); }

    this.disposeGroup(this.root);
    this.dirty = true;
    this.renderer.shadowMap.needsUpdate = true;
    this.pickables = [];
    this.lightMarkers = [];
    this.coveStrips = [];
    this.wallItems = [];
    this.beamSources = [];
    const t = inp.target;
    this.renderer.toneMappingExposure = EXPOSURE_K / (t * (this.light.day ? DAY_ADAPT : 1));
    const lv = (role) => this.light.levels[role] ?? 1;
    const tint = kelvinToRgb(this.light.cct || inp.cct).map((c) => c + (1 - c) * WHITE_BALANCE);
    const color = new THREE.Color().setRGB(...tint, THREE.SRGBColorSpace);
    // One stable callback, so a model still loading redraws the room once, not once per edit.
    const rebuildLater = (this.rebuildLater ||= () => this.rebuild());
    // Window: dusk blue at night, bright sky by day (in display units, like the glow).
    this.glass.emissive.set(this.light.day ? '#f3faff' : '#6484ac');
    this.glass.emissiveIntensity = (this.light.day ? 1.5 : 0.48) / this.renderer.toneMappingExposure;

    for (const d of inp.down) {
      const p = productByHandle(d.handle);
      const g = realModel(d.handle, rebuildLater) || downlightModel(p, inp.finish);
      g.position.copy(this.at(d.x, d.y, H));
      this.lightUp(g, color, this.glowFor(d.lm, 0.005, lv(d.role)));
      this.root.add(g);
      this.addPickable(g, { type: 'fixture', id: d.id });
      // Downlights have no IES file yet: estimated beam, field ≈ 1.6 × beam.
      this.beamSources.push({ ref: { type: 'fixture', id: d.id }, pos: this.at(d.x, d.y, H - 0.02), dir: new THREE.Vector3(0, -1, 0), beam: d.beam, field: Math.min(170, d.beam * 1.6) });
    }
    // Ambient and task downlights are separate circuits, so each is clustered and dimmed on its own.
    for (const role of ['ambient', 'task']) {
      const level = lv(role);
      const group = inp.down.filter((d) => (d.role || 'ambient') === role);
      if (level > 0 && group.length) for (const c of clusterLights(group, inp.room, role === 'task' ? 6 : 12)) this.spot(this.at(c.x, c.y, H - 0.02), this.at(c.x, c.y, 0), c, color, level);
    }

    if (inp.track) {
      const { x0, x1, y } = inp.track;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.03, 0.035), new THREE.MeshStandardMaterial({ color: '#1b1d1c', roughness: 0.5 }));
      bar.position.copy(this.at((x0 + x1) / 2, y, H - 0.015));
      this.root.add(bar);
      // Each head: its model (real GLB when listed and loaded), aimed at the back wall at 1.4 m
      // (Tito hangs and shines down); the light starts at the model's own emitter(s).
      const level = lv('accent');
      const items = [];
      for (const h of inp.heads) {
        const p = productByHandle(h.handle);
        const real = realModel(h.handle, rebuildLater);
        const g = real || trackHeadModel(p, inp.finish);
        g.position.copy(this.at(h.x, h.y, H - 0.03));
        this.root.add(g);
        const tito = GLB_HEADS[h.handle]?.tito;
        let target = this.at(h.x, 0, 1.4);
        let ems = null;
        if (real) {
          g.updateMatrixWorld(true);
          if (tito) { hangHead(g, Math.min(1.2, Math.max(0.3, H - 2.1))); target = null; }
          else aimHead(g, target.clone().sub(g.position));
          ems = emittersOf(g);
        }
        if (!ems?.length) {
          g.updateMatrixWorld(true);
          ems = [{ pos: g.localToWorld(g.userData.lightAt?.clone() || new THREE.Vector3(0, -0.13, 0)), dir: null }];
        }
        const pos = ems.reduce((v, e) => v.add(e.pos), new THREE.Vector3()).divideScalar(ems.length);
        // The light follows the fitting's own optical axis (tilt is limited to 0–90°), not the wish.
        const dir = ems[0].dir ? ems.reduce((v, e) => v.add(e.dir), new THREE.Vector3()).normalize() : null;
        if (dir) target = pos.clone().add(dir);
        else if (!target) target = pos.clone().add(new THREE.Vector3(0, -1, 0));
        this.lightUp(g, color, this.glowFor(h.lm, 0.002, level));
        this.addPickable(g, { type: 'fixture', id: h.id });
        items.push({ ...h, key: `${h.handle}|${h.beam}`, n: IES[h.handle]?.emitters || 1, pos, target });
        const prof = iesFor(h.handle, h.beam);
        this.beamSources.push({ ref: { type: 'fixture', id: h.id }, pos, dir: target.clone().sub(pos).normalize(), beam: prof ? prof.beam : h.beam, field: prof ? prof.field : Math.min(170, h.beam * 1.6) });
      }
      // ≤ 8 head lights keeps the shader within low-end GPU light limits. Heads with an IES file are
      // lit from it; neighbours of the same product and beam may share one light (emitters summed).
      if (level > 0) {
        for (const b of groupAlong(items, this.iesBudget())) {
          const head = b.items[0], prof = iesFor(head.handle, head.beam);
          const avg = (k) => b.items.reduce((v, it) => v.add(it[k]), new THREE.Vector3()).divideScalar(b.items.length);
          const pos = avg('pos'), target = avg('target');
          if (!prof) {
            this.spot(pos, target, { lm: b.items.reduce((s2, it) => s2 + it.lm, 0), beam: head.beam }, color, level);
            continue;
          }
          const sp = iesSpot(prof, color, b.n * level);
          sp.position.copy(pos);
          sp.target.position.copy(target);
          this.root.add(sp, sp.target);
        }
      }
    }

    if (inp.coveLmPerM > 0) {
      // Each run washes the upper part of its wall (the cut-away hides the ceiling a real cove lights).
      // Only the walls that get strip (coveRuns, shared with the quote).
      const at = {
        n: [L / 2, 0.15, L, L / 2, 0], s: [L / 2, W - 0.15, L, L / 2, W], w: [0.15, W / 2, W, 0, W / 2], e: [L - 0.15, W / 2, W, L, W / 2],
      };
      for (const [x, y, len, wx, wy] of (inp.coveRuns || []).map((r) => at[r.face])) {
        // The glowing line runs along its wall (box length on x for the long walls, on z for the short ones).
        const alongX = wy === 0 || wy === W;
        const strip = new THREE.Mesh(new THREE.BoxGeometry(alongX ? len : 0.012, 0.012, alongX ? 0.012 : len), new THREE.MeshStandardMaterial({ color: '#f2f2ee' }));
        strip.material.userData.glow = true;
        strip.position.copy(this.at(x, y, H - 0.12));
        strip.userData.face = wy === 0 ? 'n' : wy === W ? 's' : wx === 0 ? 'w' : 'e';
        this.coveStrips.push(strip);
        const level = lv('ambient');
        this.lightUp(strip, color, this.glowFor(inp.coveLmPerM, 0.012, level));
        this.root.add(strip);
        if (!level) continue;
        // What the eye sees on the wall: an even wash (see wash.js), not the area light's grazing pattern.
        const wash = this.washMesh(strip.userData.face, len, H, color, washPeak(inp.coveLmPerM, level, this.renderer.toneMappingExposure, washDepth(H)));
        wash.position.copy(this.at(wx, wy, 0));
        this.coveStrips.push(wash);
        this.root.add(wash);
        // A soft fill from the strip on the floor and furniture: a 0.3 m wide area facing down, 0.5 m
        // off the wall, so it no longer grazes the wall it runs on (the wash above shows the wall).
        // COVE_FILL keeps the room about as bright as before; the lux figures come from calc, not from here.
        const off = 0.5 - 0.15;
        const [ox, oy] = wy === 0 ? [0, off] : wy === W ? [0, -off] : wx === 0 ? [off, 0] : [-off, 0];
        // Its ends stay 0.5 m clear of the walls at each corner (no hot spot where it would graze them).
        const run = Math.max(0.3, len - 1);
        const rect = new THREE.RectAreaLight(color, (inp.coveLmPerM * COVE_FILL * level * len) / (Math.PI * 0.3 * run), alongX ? run : 0.3, alongX ? 0.3 : run);
        rect.position.copy(this.at(x + ox, y + oy, H - 0.12));
        rect.rotation.x = -Math.PI / 2; // emits along its -z: now straight down (width on x, height on z)
        this.root.add(rect);
      }
    }

    let decorLights = 0;
    for (const d of inp.decor) {
      const p = decorById(d.pid);
      if (!p) continue;
      const g = realModel(d.pid, rebuildLater) || decorModel(p);
      const lm = lumensOf(p);
      if (d.face === 'ceiling') {
        g.position.copy(this.at(d.x, d.y, d.h));
        for (const c of g.userData.cables || []) {
          const top = c.clone().add(g.position);
          const len = H - top.y;
          if (len <= 0) continue;
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, len, 6), new THREE.MeshBasicMaterial({ color: '#2a2a2a' }));
          cable.position.set(top.x, top.y + len / 2, top.z);
          this.root.add(cable);
        }
      } else if (WALL_FACES.includes(d.face)) {
        g.position.copy(this.at(d.x, d.y, d.h));
        g.rotation.y = WALL[d.face].rotY;
      } else {
        g.position.copy(this.at(d.x, d.y, d.h));
      }
      const w = p.widthCm / 100, h = p.heightCm / 100;
      const area = p.finish === 'Stone White' ? Math.PI * (w * h + w * w / 2) : 0.004;
      const level = lv(d.role || 'decor');
      this.lightUp(g, color, this.glowFor(lm, area, level, p.finish === 'Stone White' ? STONE_CAP : GLOW_CAP));
      this.root.add(g);
      this.addPickable(g, { type: 'decor', id: d.id });
      if (!level || decorLights >= MAX_DECOR_LIGHTS) continue;
      g.updateMatrixWorld(true);
      const src = g.localToWorld(g.userData.lightAt.clone());
      if (WALL_FACES.includes(d.face)) src.add(new THREE.Vector3(0, 0, 0.15).applyAxisAngle(new THREE.Vector3(0, 1, 0), WALL[d.face].rotY));
      if (g.userData.upDown) {
        for (const dir of [1, -1]) {
          const s = new THREE.SpotLight(color, peakCandela(lm / 2, 30) * level, 0, Math.PI / 9, 0.5, 2);
          s.position.copy(src);
          s.target.position.copy(src).add(new THREE.Vector3(0, dir, 0));
          this.root.add(s, s.target);
        }
      } else {
        const pl = new THREE.PointLight(color, (lm / (4 * Math.PI)) * level, 0, 2);
        pl.position.copy(src);
        this.root.add(pl);
      }
      decorLights++;
    }

    if (inp.m7) this.drawM7(inp.m7, color, lv('ambient'), inp.m7Aim || {}, inp.m7Markers || []);
    if (this.ghost) this.drawGhost(this.ghost);

    if (this.light.beams) this.drawBeams(inp);
    else this.beamLabel.hidden = true;

    // An empty room (no lights chosen yet) is shown at dusk, bright enough to see it, with no bounce.
    const switchedOn = Object.values(this.light.levels).some((x) => x > 0);
    const chosen = inp.down.length || inp.heads.length || inp.decor.length || inp.coveLmPerM || inp.m7?.lights.length;
    const anyLight = chosen && switchedOn;
    this.root.add(new THREE.HemisphereLight(this.light.day ? 0xebf3ff : 0xb3c9ea, this.light.day ? 0xb9a18b : 0x887268, t * (this.light.day ? DAY_SKY : anyLight ? (this.light.noWindow ? NOWIN_FILL : NIGHT_FILL) : chosen ? OFF_FILL : EMPTY_FILL)));
    // Bounce light follows the layers that light the room most.
    const bounce = anyLight ? Math.max(lv('ambient'), 0.6 * lv('task'), 0.35 * lv('decor'), 0.3 * lv('accent')) : 0;
    if (bounce > 0) this.root.add(new THREE.HemisphereLight(color, color.clone().multiplyScalar(0.6), t * BOUNCE * bounce));
    // The ceiling reads as white paint: the light bounced up from the lit room below, drawn as the
    // ceiling's own matt glow (what a light shining straight up would give it: albedo × E / π), so
    // no up-light reaches furniture undersides. It follows the exposure, so it never reads as a panel.
    // Half white-balanced again: bounced light reaching the ceiling is mixed, and paint reads white.
    const upColor = anyLight ? color.clone().lerp(new THREE.Color(0xffffff), 0.5) : new THREE.Color(0xffffff);
    this.ceilingMat.emissive.copy(upColor).multiply(this.ceilingMat.color)
      .multiplyScalar(t * CEILING_FILL * (this.light.day ? DAY_ADAPT : anyLight ? 1 : 0.5) / Math.PI);
    if (this.light.day) {
      const sun = new THREE.DirectionalLight(0xfff4e0, t * DAY_SUN);
      sun.position.set(-1, 1.18, 0.42).normalize().multiplyScalar(Math.hypot(L, W, H));
      // One cached depth map for all the furniture. Walls are cut away and never cast.
      if (inp.m7) {
        const radius = Math.hypot(L, W, H * 2) / 2;
        sun.castShadow = true;
        sun.shadow.mapSize.setScalar(window.matchMedia('(max-width: 760px)').matches ? 1024 : 2048);
        Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, far: 4 * radius });
        sun.shadow.camera.updateProjectionMatrix();
        sun.shadow.normalBias = 0.009;
        sun.shadow.bias = -0.00025;
      }
      this.root.add(sun);
    }
  }

  // ---- M7 tracks and lights ------------------------------------------------------------------------

  // A track's frame in the world: start and end points, X along it, Z toward its surface.
  m7Frame(L, t) {
    const w = (p) => this.at(p.x / 1000, p.y / 1000, p.z / 1000);
    const a = w(pointOf(L, t, 'start')), b = w(pointOf(L, t, 'end'));
    const X = b.clone().sub(a).normalize();
    let Z;
    if (t.surface === 'stand') {
      // A Soar floor lamp: its track on the pole's front, facing the middle of the room.
      const f = standFacing(L, t);
      Z = this.at((t.u - f.x) / 1000, (t.stand.y - f.y) / 1000, 0).sub(this.at(t.u / 1000, t.stand.y / 1000, 0)).normalize();
      a.addScaledVector(Z, -POLE_MM / 2000); b.addScaledVector(Z, -POLE_MM / 2000);
    } else Z = new THREE.Vector3(...TOWARD[t.surface]);
    const Y = Z.clone().cross(X);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    const spec = TRACKS.find((s) => s.type === t.type);
    const recessed = spec?.mounting === 'recessed';
    // Where lights meet the track: its underside (a recessed track's face is flush with the surface).
    const below = recessed ? 0.001 : (spec?.profile.h ?? 0) / 1000;
    return { a, b, X, Z, q, recessed, spec, below, face: t.surface === 'ceiling' || t.surface === 'stand' ? null : t.surface.slice(5) };
  }

  // Tracks and light bodies: a soft neutral reflection, scaled to the exposure, so the chosen finish
  // shows (black F09 reads black, white F04 white, metals as metal), not grey or brown.
  trueFinish(g) {
    const k = FINISH_ENV / this.renderer.toneMappingExposure;
    g.traverse((o) => {
      for (const m of [].concat(o.material || [])) {
        if (m.polygonOffset || !m.isMeshStandardMaterial) continue;
        m.envMap = this.finishEnv;
        m.envMapIntensity = k;
      }
    });
    return g;
  }

  drawM7(L, color, level, aims = {}, markers = []) {
    const H = this.input.room.height;
    // A track that runs past its wall or ceiling (an old link): drawn red until it is fixed.
    // Also one across a window or door, or behind kitchen units: red shows it on dark glass too.
    const outside = new Set(markers.filter((m) => m.key.startsWith('outside:') || m.key.startsWith('opening:')).map((m) => m.key.split(':')[1]));
    const sources = [];
    this.selRun = this.selected?.type === 'track' ? new Set(runOf(L, this.selected.id)) : null;
    this.runBox = this.selRun ? new THREE.Box3() : null;
    const place = (obj, face) => {
      this.root.add(obj);
      if (face) { obj.userData.face = face; this.wallItems.push(obj); }
    };
    const selRun = this.selected?.type === 'track' ? runOf(L, this.selected.id) : [];
    const ends = new Map(L.tracks.map((t) => [t.id, { start: 'open', end: 'open' }]));
    const links = new Set();
    const frames = new Map(L.tracks.map((t) => [t.id, this.m7Frame(L, t)]));
    for (const t of L.tracks) for (const k of t.links) {
      const next = frames.get(k.to);
      if (!next) continue;
      const p = frames.get(t.id)[k.end === 'start' ? 'a' : 'b'];
      const to = k.toEnd ?? (p.distanceTo(next.a) < p.distanceTo(next.b) ? 'start' : 'end');
      const kind = k.corner === 'curve' ? 'curve' : k.corner === 'cornerFlat' ? 'corner' : 'fold';
      ends.get(t.id)[k.end] = ends.get(k.to)[to] = kind;
    }
    for (const t of L.tracks) {
      const f = frames.get(t.id);
      const stand = t.surface === 'stand';
      // The lamp's own matte white / black, drawn as the track white / black.
      const g = this.trueFinish(trackMesh(THREE, stand ? { ...t, finish: t.finish === 'F01' ? 'F04' : 'F09' } : t, ends.get(t.id)));
      if (stand) {
        const base = SOAR_BASES[soarByModel(t.stand.model).base];
        const rear = (v, span, dir) => Math.abs(dir) < 1e-5 ? Infinity : (dir > 0 ? span - v : v) / Math.abs(dir);
        const reach = Math.min(rear(t.u, L.room.length, f.Z.x), rear(t.stand.y, L.room.width, f.Z.z));
        const lead = THREE.MathUtils.clamp((reach - base.d / 2 - 22) / 1100, 0.012, 0.6);
        const body = this.trueFinish(soarBody(THREE, t.stand.model, t.finish, lead));
        body.position.copy(this.at(t.u / 1000, t.stand.y / 1000, 0));
        body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), f.Z.clone().negate());
        place(body, null);
        this.addPickable(body, { type: 'track', id: t.id }, null);
      }
      if (outside.has(t.id)) {
        g.traverse((o) => {
          if (!o.material) return;
          const red = [].concat(o.material).map((m) => {
            const c = m.clone();
            c.userData = { ...c.userData, shared: false };
            c.color?.set(GHOST_BAD);
            c.emissive?.set(GHOST_BAD).multiplyScalar(0.35);
            return c;
          });
          o.material = Array.isArray(o.material) ? red : red[0];
        });
      }
      g.quaternion.copy(f.q);
      // Recessed: the profile sits in the ceiling or wall, its face 1 mm proud of it.
      g.position.copy(f.a).add(f.b).multiplyScalar(0.5).addScaledVector(f.Z, f.recessed ? (f.spec.profile.h - 1) / 1000 : 0);
      place(g, f.face);
      for (const k of t.links) {
        const p = k.end === 'start' ? f.a : f.b;
        const key = [t.id, k.to].sort().join('/') + '/' + p.toArray().join(',');
        if (links.has(key)) continue;
        links.add(key);
        const shift = f.recessed ? (f.spec.profile.h - 1) / 1000 : 0;
        if (k.corner === 'cornerFlat') {
          const { w, h } = f.spec.profile;
          const joint = new THREE.Mesh(new THREE.BoxGeometry(w / 1000, w / 1000, h / 1000), g.children[0].material);
          joint.quaternion.copy(f.q);
          joint.position.copy(p).addScaledVector(f.Z, shift - h / 2000);
          place(joint, f.face);
          continue;
        }
        if (k.corner !== 'curve') {
          // Both rails stop at the casing of the return. Each leg carries
          // one half of the 80 mm flexible connector in its slot.
          const depth = f.recessed ? 0.001 : f.below;
          const fold = new THREE.Mesh(new THREE.BoxGeometry(depth, f.spec.profile.w / 1000, depth), g.children[0].material);
          fold.quaternion.copy(f.q);
          fold.position.copy(p).addScaledVector(f.X, (k.end === 'start' ? 1 : -1) * depth / 2)
            .addScaledVector(f.Z, -depth / 2);
          place(fold, f.face);
          continue;
        }
        const c = curveAt(t, k);
        if (!c) continue;
        const pts = c.points.map(({ u, v }) => {
          const r = surfacePoint(L, t.surface, u, v);
          return this.at(r.x / 1000, r.y / 1000, r.z / 1000).addScaledVector(f.Z, shift);
        });
        const arc = this.trueFinish(railMesh(THREE, t, pts, f.Z));
        place(arc, f.face);
        this.addPickable(arc, { type: 'track', id: t.id }, f.face);
      }
      if (t.type === 'M7H' && t.surface === 'ceiling' && t.dropMm > 0) {
        const spans = Math.ceil(t.lengthMm / 1000);
        const inset = Math.min(0.12, 45 / t.lengthMm);
        for (let i = 0; i <= spans; i++) {
          const p = f.a.clone().lerp(f.b, inset + i / spans * (1 - 2 * inset));
          const len = H - p.y;
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, len, 6), new THREE.MeshBasicMaterial({ color: '#2a2a2a' }));
          cable.position.set(p.x, p.y + len / 2, p.z);
          const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.011, 0.022, 16), g.children[0].material);
          rose.position.set(p.x, H - 0.011, p.z);
          const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.012, 12), g.children[0].material);
          ferrule.position.set(p.x, p.y + 0.006, p.z);
          this.root.add(cable, rose, ferrule);
        }
      }
      this.addPickable(g, { type: 'track', id: t.id }, f.face);
      if (this.selected?.type === 'track' && selRun.includes(t.id) && !stand) {
        // End handles on every free end of the picked run: drag one to make that piece longer or
        // shorter (0.1 m steps); tap one to pick that piece and end (it grows half as big again) for
        // the direction keys.
        const joined = linkedEnds(L, t);
        for (const [end, p] of [['start', f.a], ['end', f.b]]) {
          if (joined.has(end)) continue;
          const h = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 14), new THREE.MeshBasicMaterial({ color: ACCENT, toneMapped: false }));
          if (this.selected.id === t.id && this.selected.end === end) h.scale.setScalar(1.5);
          h.position.copy(p).addScaledVector(f.Z, -f.below / 2);
          place(h, f.face);
          this.addPickable(h, { type: 'track-end', id: t.id, end }, f.face);
        }
      }
    }
    if (this.runBox && !this.runBox.isEmpty()) this.root.add(new THREE.Box3Helper(this.runBox.expandByScalar(0.02), ACCENT));
    this.runBox = null;
    for (const l of L.lights) {
      const t = L.tracks.find((x) => x.id === l.track);
      const found = variantByCode(l.code);
      if (!t || !found) continue;
      const f = frames.get(t.id);
      let g;
      try { g = this.trueFinish(lightMesh(THREE, found.family, found.variant, l.finish, l.dropMm)); } catch { continue; }
      g.quaternion.copy(f.q);
      g.position.copy(f.a).addScaledVector(f.X, l.offsetMm / 1000).addScaledVector(f.Z, -f.below);
      const a = aims[l.id];
      const dir = a ? new THREE.Vector3(a.x, a.z, a.y).normalize() : f.Z.clone().negate();
      const local = dir.clone().applyQuaternion(f.q.clone().invert());
      const pos = poseHead(THREE, g, found, local, lightHeightMm(l, found)).applyQuaternion(f.q).add(g.position);
      const out = found.family.adjustable ? dir : f.Z.clone().negate();
      g.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.polygonOffset) m.userData.glow = true; });
      const lm = m7Lumens(found.variant);
      this.lightUp(g, color, this.glowFor(lm, 0.003, level));
      place(g, f.face);
      this.addPickable(g, { type: 'light', id: l.id }, f.face);
      // A soft glow on the head while it is too small on screen to find (a ring when picked).
      const picked = this.selected?.type === 'light' && this.selected.id === l.id;
      const mk = makeMarker(THREE, { acrossM: headAcrossMm(found) / 1000, picked, accent: `#${ACCENT.toString(16).padStart(6, '0')}` });
      mk.position.copy(pos).addScaledVector(out, -headTallMm(found) / 2000);
      mk.userData.track = t.id;
      mk.userData.light = l.id;
      place(mk, f.face);
      this.lightMarkers.push(mk);
      sources.push({ pos, dir, lm, beam: l.beamDeg ?? found.variant.beamDeg ?? found.variant.beamRangeDeg?.[0] ?? 110, across: headAcrossMm(found) / 1000, face: f.face });
    }
    if (level > 0) this.glows(sources, color, level);
    // Warnings: a small marker by the light or track with the problem (red), or advice (amber).
    for (const m of markers) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.04, 18, 12), new THREE.MeshBasicMaterial({ color: m.severity === 'problem' ? 0xc8352b : 0xd99a1e, toneMapped: false, depthTest: false, transparent: true }));
      dot.renderOrder = 10;
      dot.raycast = () => {};
      dot.position.copy(this.at(m.x / 1000, m.y / 1000, m.z / 1000));
      dot.userData.marker = m.key;
      const mt = L.tracks.find((x) => x.id === m.key.split(':')[1]);
      place(dot, mt && mt.surface !== 'ceiling' ? mt.surface.slice(5) : null);
    }
    this.markers = markers;
    if (!level || !sources.length) return;
    // Up to M7_LIGHTS spotlights: neighbours (in list order, so along a track) share one.
    const per = Math.ceil(sources.length / M7_LIGHTS);
    for (let i = 0; i < sources.length; i += per) {
      const group = sources.slice(i, i + per);
      const pos = group.reduce((v, s) => v.add(s.pos), new THREE.Vector3()).divideScalar(group.length);
      const dir = group.reduce((v, s) => v.add(s.dir), new THREE.Vector3()).normalize();
      const lm = group.reduce((n, s) => n + s.lm, 0);
      // Soften narrow, high-candela hot spots without changing the calculated lux.
      const beam = group[0].beam;
      const peak = peakCandela(lm, beam);
      const knee = 8 * this.input.target;
      const gain = 1 / Math.sqrt(1 + peak / knee);
      const spot = this.spot(pos, pos.clone().add(dir), { lm, beam: Math.min(115, beam * 1.1) }, color, level * gain);
      // A single cached shadow resolves the primary pool on the floor, upholstery
      // and joinery. Daylight uses its own map instead.
      if (!this.light.day && i === 0) {
        spot.castShadow = true;
        spot.shadow.mapSize.setScalar(window.matchMedia('(max-width: 760px)').matches ? 512 : 1024);
        spot.shadow.normalBias = 0.009;
        spot.shadow.bias = -0.0004;
      }
    }

    // A broad, warm return from the illuminated zone. Weight the centre by
    // output and move it with the aim, keeping the fill away from the walls.
    if (!this.light.day) {
      const centre = new THREE.Vector3();
      const { length, width, height } = this.input.room;
      let flux = 0;
      for (const src of sources) {
        centre.addScaledVector(src.pos, src.lm).addScaledVector(src.dir, src.lm * height * 0.42);
        flux += src.lm;
      }
      if (flux > 0) {
        const reach = Math.min(4, height);
        const bounce = new THREE.PointLight(color, Math.min(flux / 22, this.input.target * 0.78) * level);
        centre.divideScalar(flux);
        bounce.position.set(THREE.MathUtils.clamp(centre.x, -length * 0.35, length * 0.35),
          height - reach * 0.12, THREE.MathUtils.clamp(centre.z, -width * 0.35, width * 0.35));
        this.root.add(bounce);
      }
    }
  }

  // A halo follows each aperture. Spotlights put the actual pool on the receiving
  // geometry, so it wraps over a sofa or worktop edge and cannot float in space.
  glows(sources, color, level) {
    const tex = glowTexture();
    for (const s of sources) {
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: color.clone().lerp(new THREE.Color(1, 1, 1), 0.5).multiplyScalar(HALO * level * (this.light.day ? 0.42 : 1)), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
      halo.scale.setScalar(THREE.MathUtils.clamp(s.across * HALO_SIZE, 0.06, 0.24));
      halo.position.copy(s.pos).addScaledVector(s.dir, 0.004);
      halo.raycast = () => {};
      this.root.add(halo);
      if (s.face) { halo.userData.face = s.face; this.wallItems.push(halo); }
    }
  }

  // The plane a track moves in (world), and a world point on it in that surface's (u, v) mm.
  m7Plane(L, t) {
    const { length: Lm, width: Wm } = this.input.room;
    switch (t.surface) {
      case 'stand': return new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); // the floor
      case 'ceiling': return new THREE.Plane(new THREE.Vector3(0, 1, 0), -pointOf(L, t, 'start').z / 1000);
      case 'wall-n': return new THREE.Plane(new THREE.Vector3(0, 0, 1), Wm / 2);
      case 'wall-s': return new THREE.Plane(new THREE.Vector3(0, 0, -1), Wm / 2);
      case 'wall-w': return new THREE.Plane(new THREE.Vector3(1, 0, 0), Lm / 2);
      default: return new THREE.Plane(new THREE.Vector3(-1, 0, 0), Lm / 2);
    }
  }

  // Where along a track (mm on its axis, as t.u / t.v) the pointer ray passes closest to the track's
  // line; null when the ray runs along the line (no single nearest point).
  alongTrack(t, ray) {
    const f = this.m7Frame(this.input.m7, t);
    const w = f.a.clone().sub(ray.origin);
    const b = f.X.dot(ray.direction), d = f.X.dot(w), e = ray.direction.dot(w);
    const den = 1 - b * b;
    if (den < 1e-6) return null;
    const s = (b * e - d) / den; // metres from the start along X
    return t[t.axis] + s * 1000;
  }

  m7Surface(L, surface, v) {
    const p = this.toPlan(v);
    const x = p.x * 1000, y = p.y * 1000, z = p.z * 1000;
    switch (surface) {
      case 'stand':
      case 'ceiling': return { u: x, v: y };
      case 'wall-n': return { u: x, v: z };
      case 'wall-e': return { u: y, v: z };
      case 'wall-s': return { u: L.room.length - x, v: z };
      default: return { u: L.room.width - y, v: z };
    }
  }

  // ---- Drag and drop: the surface under the pointer, the ghost ----------------------------------------

  // See-through preview of where a track or light will land (room mm: a to b, or one spot), with the
  // surface it goes on lit up. Red when it cannot go there.
  setGhost(g) {
    if (!g && !this.ghost) return;
    this.ghost = g;
    this.rebuild();
  }

  drawGhost(g) {
    const { length: RL, width: RW, height: RH } = this.input.room;
    const color = g.ok ? GHOST_OK : GHOST_BAD;
    const see = (opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    // The surface: a thin sheet just inside the room.
    const sheet = g.surface === 'ceiling' ? new THREE.Mesh(new THREE.PlaneGeometry(RL, RW), see(0.16))
      : new THREE.Mesh(new THREE.PlaneGeometry(g.surface === 'wall-n' || g.surface === 'wall-s' ? RL : RW, RH), see(0.16));
    const face = g.surface === 'ceiling' ? null : g.surface.slice(5);
    if (!face) { sheet.rotation.x = Math.PI / 2; sheet.position.set(0, RH - 0.004, 0); }
    else {
      sheet.rotation.y = WALL[face].rotY;
      const n = new THREE.Vector3(...TOWARD[g.surface]).negate();
      sheet.position.set(face === 'e' ? RL / 2 : face === 'w' ? -RL / 2 : 0, RH / 2, face === 'n' ? -RW / 2 : face === 's' ? RW / 2 : 0).addScaledVector(n, 0.004);
    }
    sheet.renderOrder = 8;
    sheet.raycast = () => {};
    const a = this.at(g.a.x / 1000, g.a.y / 1000, g.a.z / 1000), b = this.at(g.b.x / 1000, g.b.y / 1000, g.b.z / 1000);
    const len = a.distanceTo(b);
    const bar = new THREE.Mesh(len > 1e-3 ? new THREE.BoxGeometry(len, 0.07, 0.07) : new THREE.BoxGeometry(0.11, 0.11, 0.11), see(0.6));
    bar.position.copy(a).add(b).multiplyScalar(0.5);
    if (len > 1e-3) bar.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), b.clone().sub(a).normalize());
    bar.renderOrder = 9;
    bar.raycast = () => {};
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(bar.geometry), new THREE.LineBasicMaterial({ color, toneMapped: false }));
    edge.position.copy(bar.position);
    edge.quaternion.copy(bar.quaternion);
    this.root.add(sheet, bar, edge);
    for (const o of [sheet, bar, edge]) if (face) { o.userData.face = face; this.wallItems.push(o); }
    // On the ceiling: its shadow on the floor with lines up to it, so from above it reads as "on the
    // ceiling over this spot" (the ceiling is see-through, so the ghost alone seems to float).
    if (!face) {
      const fa = this.at(g.a.x / 1000, g.a.y / 1000, 0.01), fb = this.at(g.b.x / 1000, g.b.y / 1000, 0.01);
      const flen = fa.distanceTo(fb);
      const foot = new THREE.Mesh(flen > 1e-3 ? new THREE.BoxGeometry(flen, 0.004, 0.09) : new THREE.CylinderGeometry(0.08, 0.08, 0.004, 24), see(0.45));
      foot.position.copy(fa).add(fb).multiplyScalar(0.5);
      if (flen > 1e-3) foot.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), fb.clone().sub(fa).normalize());
      const ends = flen > 1e-3 ? [[fa, a], [fb, b]] : [[fa, a]];
      const drop = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ends.flat()),
        new THREE.LineDashedMaterial({ color, dashSize: 0.08, gapSize: 0.06, transparent: true, opacity: 0.8, toneMapped: false }));
      drop.computeLineDistances();
      for (const o of [foot, drop]) { o.renderOrder = 9; o.raycast = () => {}; }
      this.root.add(foot, drop);
    }
  }

  // Room point (mm) -> a surface's (u, v) mm.
  surfaceUV(surface, p) {
    const { length: RL, width: RW } = this.input.m7.room;
    switch (surface) {
      case 'ceiling': return { u: p.x, v: p.y };
      case 'wall-n': return { u: p.x, v: p.z };
      case 'wall-e': return { u: p.y, v: p.z };
      case 'wall-s': return { u: RL - p.x, v: p.z };
      default: return { u: RW - p.y, v: p.z };
    }
  }

  // The ceiling or wall under the pointer: { surface, u, v } (mm) or null. From inside the room the
  // nearest surface wins. From above (the ceiling is see-through) a wall wins where it shows, except
  // its top 50 cm, which counts as the ceiling beside it unless `current` is that wall; the floor
  // counts as the ceiling above it.
  surfaceAt(e, current = null) {
    if (!this.input?.m7) return null;
    const { length: L, width: W, height: H } = this.input.room;
    const ray = this.rayFrom(e).ray;
    const mm = (p) => ({ x: p.x * 1000, y: p.y * 1000, z: p.z * 1000 });
    const inside = (p) => p.x >= 0 && p.x <= L && p.y >= 0 && p.y <= W;
    const onPlane = (y) => {
      const v = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
      return v && { v, p: this.toPlan(v), dist: v.distanceTo(ray.origin) };
    };
    const wall = this.wallHit(ray);
    const wallPick = wall && { surface: `wall-${wall.face}`, ...this.surfaceUV(`wall-${wall.face}`, mm({ x: wall.x, y: wall.y, z: wall.h })) };
    const ceil = onPlane(H);
    const ceilPick = ceil && inside(ceil.p) && { surface: 'ceiling', u: ceil.p.x * 1000, v: ceil.p.y * 1000 };
    const floor = onPlane(0);
    const floorPick = floor && inside(floor.p) && { surface: 'ceiling', u: floor.p.x * 1000, v: floor.p.y * 1000 };
    if (this.camera.position.y < H) {
      const hits = [wall && { pick: wallPick, dist: wall.dist }, ceilPick && { pick: ceilPick, dist: ceil.dist }].filter(Boolean);
      hits.sort((a, b) => a.dist - b.dist);
      return hits[0]?.pick || floorPick || null;
    }
    if (wall && (!floor || wall.dist < floor.dist || !floorPick)) {
      if (wall.h < H - 0.5 || current === wallPick.surface) return wallPick;
      if (ceil) {
        const c = { x: Math.min(L, Math.max(0, ceil.p.x)), y: Math.min(W, Math.max(0, ceil.p.y)) };
        return { surface: 'ceiling', u: c.x * 1000, v: c.y * 1000 };
      }
      return wallPick;
    }
    return floorPick || null;
  }

  // What a light card dragged here would land on: a track (and how far along it), else a surface.
  // `surfaceOnly`: a new track goes on the ceiling or wall under the pointer, even over a track.
  dropTargetAt(e, { surfaceOnly = false } = {}) {
    const M = this.input?.m7;
    if (!M) return null;
    const hit = surfaceOnly ? null : this.pick(e);
    const ref = hit?.ref;
    const trackId = ref?.type === 'track' || ref?.type === 'track-end' ? ref.id
      : ref?.type === 'light' ? M.lights.find((l) => l.id === ref.id)?.track : null;
    const t = trackId && M.tracks.find((x) => x.id === trackId);
    if (t) {
      const at = this.rayFrom(e).ray.intersectPlane(this.m7Plane(M, t), new THREE.Vector3()) || hit.point;
      const p = this.m7Surface(M, t.surface, at);
      return { kind: 'track', id: t.id, offset: p[t.axis] - t[t.axis] };
    }
    const s = this.surfaceAt(e);
    return s && { kind: 'surface', ...s };
  }

  // ---- Beam coverage --------------------------------------------------------------------------------

  // Every light's beam edge (50 %) as a faint outline; the selected light also gets its field edge
  // (10 %), the cone and a label. One clear light at a time — the rest stay quiet.
  drawBeams(inp) {
    const room = inp.room;
    const boxes = inp.furniture.filter((f) => f.kind !== 'rug').map((f) => ({ x: f.x, y: f.y, w: f.w, d: f.d, h: f.h }));
    const planOf = (v) => this.toPlan(v);
    const dirPlan = (d) => ({ x: d.x, y: d.z, z: d.y });
    const loop = (pts, src, opacity) => {
      if (pts.length < 3) return;
      // Lift each point 5 mm toward the light so the outline never sinks into the surface.
      const world = pts.map((p) => { const w = this.at(p.x, p.y, p.z); return w.add(src.clone().sub(w).normalize().multiplyScalar(0.005)); });
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(world), new THREE.LineBasicMaterial({ color: BEAM_LINE, transparent: true, opacity, toneMapped: false }));
      this.root.add(line);
      return world;
    };
    this.beamLabel.hidden = true;
    this.beamAnchor = null;
    for (const b of this.beamSources) {
      // "Show where it shines" for one group: only that group's beams.
      if (this.light.beamIds && !this.light.beamIds.includes(b.ref.id)) continue;
      const p = planOf(b.pos), d = dirPlan(b.dir);
      const sel = this.selected && this.selected.type === b.ref.type && this.selected.id === b.ref.id;
      const beam = footprint({ pos: p, dir: d, halfAngleDeg: b.beam / 2 }, room, boxes);
      const edge = loop(beam.points, b.pos, sel ? 1 : 0.22);
      if (!sel) continue;
      loop(footprint({ pos: p, dir: d, halfAngleDeg: b.field / 2 }, room, boxes).points, b.pos, 0.5);
      if (edge) {
        const cone = [0, 12, 24, 36].flatMap((i) => [b.pos, edge[i]]);
        this.root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cone), new THREE.LineBasicMaterial({ color: BEAM_LINE, transparent: true, opacity: 0.8, toneMapped: false })));
      }
      const deg = Math.round(b.beam);
      this.beamLabel.textContent = beam.diameter ? `${deg}° · Ø ${beam.diameter.toFixed(1)} m at ${beam.distance.toFixed(1)} m` : `${deg}° beam`;
      this.beamAnchor = edge ? edge[0].clone() : b.pos.clone();
      this.beamLabel.hidden = false;
    }
  }

  placeBeamLabel() {
    if (this.beamLabel.hidden || !this.beamAnchor) return;
    const v = this.beamAnchor.clone().project(this.camera);
    const r = this.renderer.domElement;
    this.beamLabel.style.transform = `translate(${((v.x + 1) / 2) * r.clientWidth}px, ${((1 - v.y) / 2) * r.clientHeight}px)`;
  }

  // ---- Pointer: select and drag ------------------------------------------------------------------

  rayFrom(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster;
  }

  pick(e) {
    // Hit boxes made by a rebuild since the last frame (a pick rebuilds the scene; the second click of
    // a double click comes before the next frame) need their world matrices first.
    this.root.updateMatrixWorld();
    const seen = this.pickables.filter((p) => !p.userData.face || this.walls?.[p.userData.face]?.visible !== false);
    const hits = this.rayFrom(e).intersectObjects(seen, false);
    // A selected track's end handle wins over the track it sits on; the selected item wins over
    // anything near it on screen (a wall track just under a ceiling track).
    const sel = this.selected;
    // A light wins over the track it hangs on (heads are tiny; the track is easy to hit between them).
    const ref0 = hits[0]?.object.userData.ref;
    const onTrack = ref0?.type === 'track' && hits.find((h) => h.object.userData.ref.type === 'light'
      && this.input.m7?.lights.some((l) => l.id === h.object.userData.ref.id && l.track === ref0.id));
    const hit = hits.find((h) => h.object.userData.ref.type === 'track-end') || onTrack
      || (sel && hits.find((h) => h.object.userData.ref.type === sel.type && h.object.userData.ref.id === sel.id)) || hits[0];
    return hit ? { ref: hit.object.userData.ref, point: hit.point } : null;
  }

  // Nearest wall hit among the walls the camera can see (the cut-away hides the others).
  wallHit(ray) {
    const { length: L, width: W, height: H } = this.input.room;
    const cam = this.camera.position;
    const walls = [
      { face: 'n', plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), W / 2), seen: cam.z > -W / 2 },
      { face: 's', plane: new THREE.Plane(new THREE.Vector3(0, 0, -1), W / 2), seen: cam.z < W / 2 },
      { face: 'w', plane: new THREE.Plane(new THREE.Vector3(1, 0, 0), L / 2), seen: cam.x > -L / 2 },
      { face: 'e', plane: new THREE.Plane(new THREE.Vector3(-1, 0, 0), L / 2), seen: cam.x < L / 2 },
    ];
    let best = null;
    for (const w of walls) {
      if (!w.seen) continue;
      const v = ray.intersectPlane(w.plane, new THREE.Vector3());
      if (!v) continue;
      const p = this.toPlan(v);
      if (p.x < -0.01 || p.x > L + 0.01 || p.y < -0.01 || p.y > W + 0.01 || p.z < 0 || p.z > H) continue;
      const dist = v.distanceTo(ray.origin);
      if (!best || dist < best.dist) best = { face: w.face, x: p.x, y: p.y, h: p.z, dist };
    }
    return best;
  }

  dragTarget(e) {
    const d = this.drag;
    const ray = this.rayFrom(e).ray;
    if (d.surface === 'none') return null;
    if (d.surface === 'm7') {
      // A track dragged onto another surface: its centre goes where the pointer is. Checked
      // first, so a wall below the ceiling's horizon is still found when the ray misses the ceiling.
      // The first 40 px stay on its own surface, so a short drag never jumps to the wall behind it.
      const far = d.press && Math.hypot(e.clientX - d.press.x, e.clientY - d.press.y) >= 40;
      if (d.ref.type === 'track' && far && d.track.surface !== 'stand') {
        const s = this.surfaceAt(e, d.current);
        if (s && s.surface !== d.track.surface) { d.current = s.surface; return s; }
      }
      // An end or a light only moves along its track: the point on the track's line nearest the
      // pointer ray. (The wall's plane cannot be used: seen edge-on, the ray never meets it.)
      if (d.ref.type === 'track-end' || d.ref.type === 'light') {
        const along = this.alongTrack(d.track, ray);
        if (along === null) return null;
        if (d.ref.type === 'track-end') return { along };
        return { offset: d.origin.offset + along - d.grab[d.track.axis] };
      }
      const v = ray.intersectPlane(d.plane, new THREE.Vector3());
      if (!v) return null;
      const p = this.m7Surface(this.input.m7, d.track.surface, v);
      d.current = d.track.surface;
      return { u: d.origin.u + p.u - d.grab.u, v: d.origin.v + p.v - d.grab.v };
    }
    if (d.surface === 'wall') {
      const hit = this.wallHit(ray);
      return hit ? { face: hit.face, x: hit.x, y: hit.y, h: hit.h } : null;
    }
    if (d.surface === 'top') {
      const hit = this.raycaster.intersectObjects(this.tops, false)[0];
      if (hit) { const p = this.toPlan(hit.point); return { x: p.x, y: p.y }; }
      const v = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      if (!v) return null;
      const p = this.toPlan(v);
      return { x: p.x, y: p.y };
    }
    // Horizontal move at the height it was grabbed, so the fitting stays under the finger.
    const v = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -d.grab.y), new THREE.Vector3());
    if (!v) return null;
    const p = this.toPlan(v), g = this.toPlan(d.grab);
    return { x: d.origin.x + p.x - g.x, y: d.origin.y + p.y - g.y };
  }

  bindPointer() {
    const el = this.renderer.domElement;
    // Capture phase on the host runs before OrbitControls' own listener, so a drag on a fitting never orbits.
    this.host.addEventListener('pointerdown', (e) => {
      if (!this.input || e.button !== 0 || this.drag) return;
      const hit = this.pick(e);
      this.press = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, point: hit?.point ?? null };
      if (!hit) { this.settlePivot(); return; }
      const ref = hit.ref;
      if (['track', 'track-end', 'light'].includes(ref.type)) {
        const L = this.input.m7;
        const t = L?.tracks.find((x) => x.id === ref.id);
        this.controls.enabled = false;
        if (ref.type === 'light') {
          // A light slides along its own track: the pointer on the track's surface plane, along its axis.
          const l = L?.lights.find((x) => x.id === ref.id);
          const lt = l && L.tracks.find((x) => x.id === l.track);
          if (!lt) { this.drag = { ref, surface: 'none', moved: false, pointerId: e.pointerId }; return; }
          const plane = this.m7Plane(L, lt);
          const at = this.rayFrom(e).ray.intersectPlane(plane, new THREE.Vector3()) || hit.point.clone();
          const grab = this.m7Surface(L, lt.surface, at);
          // Measured the same way as the drag (dragTarget), so the light does not jump on the first move.
          grab[lt.axis] = this.alongTrack(lt, this.rayFrom(e).ray) ?? grab[lt.axis];
          this.drag = { ref, surface: 'm7', track: lt, plane, grab, origin: { offset: l.offsetMm }, moved: false, pointerId: e.pointerId };
          el.style.cursor = 'grabbing';
          return;
        }
        if (!t) {
          this.drag = { ref, surface: 'none', moved: false, pointerId: e.pointerId };
          return;
        }
        const plane = this.m7Plane(L, t);
        const at = this.rayFrom(e).ray.intersectPlane(plane, new THREE.Vector3()) || hit.point.clone();
        this.drag = { ref, surface: 'm7', track: t, plane, grab: this.m7Surface(L, t.surface, at), origin: { u: t.u, v: t.v }, current: t.surface, press: { x: e.clientX, y: e.clientY }, moved: false, pointerId: e.pointerId };
        el.style.cursor = 'grabbing';
        return;
      }
      const item = ref.type === 'decor' ? this.input.decor.find((x) => x.id === ref.id)
        : [...this.input.down, ...this.input.heads].find((x) => x.id === ref.id);
      if (!item) return;
      const kind = ref.type === 'decor' ? decorById(item.pid)?.kind : 'fixture';
      const surface = kind === 'wall' ? 'wall' : kind === 'table' ? 'top' : 'plane';
      this.controls.enabled = false;
      this.drag = { ref, surface, grab: hit.point.clone(), origin: { x: item.x, y: item.y }, moved: false, pointerId: e.pointerId };
      el.style.cursor = 'grabbing';
    }, true);

    window.addEventListener('pointermove', (e) => {
      if (this.drag && e.pointerId === this.drag.pointerId) {
        if (!this.drag.moved && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) < 4) return;
        this.drag.moved = true;
        const target = this.dragTarget(e);
        if (target) this.on.onMove?.(this.drag.ref, target);
        return;
      }
      if (e.target !== el || e.pointerType !== 'mouse') return;
      if (!e.buttons) el.style.cursor = this.pick(e) ? 'grab' : this.idleCursor();
      // Dragging the room: right button (or the left in move mode) slides it, else it turns.
      else el.style.cursor = (e.buttons & 2) || ((e.buttons & 1) && this.moveMode) ? 'move' : ROTATE_CURSOR;
    });

    const end = (e) => {
      if (this.drag && e.pointerId === this.drag.pointerId) {
        const { ref, moved } = this.drag;
        this.drag = null;
        this.controls.enabled = true;
        el.style.cursor = this.idleCursor();
        if (moved) { this.on.onDrop?.(ref); this.lastPick = null; } else {
          const at = this.press?.point ?? null;
          this.on.onSelect?.(ref);
          // A double click or double tap on a track or light: ease in close to see its lights.
          const now = performance.now(), last = this.lastPick, item = ref.type === 'track-end' ? { type: 'track', id: ref.id } : ref;
          if (last && now - last.t < 400 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30 && last.item.type === item.type && last.item.id === item.id) {
            this.lastPick = null;
            if (this.closeUp(item, at)) this.on.onCloseUp?.(item);
          } else this.lastPick = { t: now, x: e.clientX, y: e.clientY, item };
        }
        this.lastTap = null;
      } else if (this.press && e.pointerId === this.press.pointerId && e.target === el
        && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) < 4) {
        this.on.onSelect?.(null);
        this.lastPick = null;
        // A double click or double tap on empty floor or background: back to the whole room.
        const now = performance.now(), last = this.lastTap;
        if (last && now - last.t < 400 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30) {
          this.lastTap = null;
          this.resetView({ ease: true });
        } else this.lastTap = { t: now, x: e.clientX, y: e.clientY };
      }
      this.press = null;
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', (e) => {
      if (this.drag && e.pointerId === this.drag.pointerId) { this.drag = null; this.controls.enabled = true; this.on.onDrop?.(null); }
      this.press = null;
    });
  }

  // Screen position (CSS px, relative to the canvas) of a fitting, for automated checks.
  // How many IES track lights a material can take on this GPU. Each one samples two textures (its
  // profile map and its shadow map); a material also needs its own maps and the cove's two LTC
  // tables. Over the GPU's limit (16 on most Macs) the shader fails and the room disappears.
  iesBudget() {
    const forced = Number(new URLSearchParams(location.search).get('maxtex'));
    const max = forced || this.renderer.capabilities.maxTextures || 16;
    return Math.max(1, Math.min(8, Math.floor((max - 6) / 2)));
  }

  // Most textures any compiled shader samples, and the GPU limit: for the budget check.
  samplerUse() {
    const gl = this.renderer.getContext();
    const SAMPLERS = new Set([gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_3D, gl.SAMPLER_2D_ARRAY].filter(Boolean));
    let most = 0;
    for (const p of this.renderer.info.programs || []) {
      const prog = p.program;
      let n = 0;
      const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) { const u = gl.getActiveUniform(prog, i); if (SAMPLERS.has(u.type)) n += u.size; }
      most = Math.max(most, n);
    }
    return { most, limit: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), budget: this.iesBudget() };
  }

  // Real-world size (m) of every piece of furniture and every light as drawn: for scale checks.
  measure() {
    const size = (o) => { o.updateMatrixWorld(true); const s = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()); return [s.x, s.y, s.z].map((v) => Math.round(v * 1000) / 1000); };
    return {
      furniture: this.staticRoot.children.filter((g) => g.userData.piece).map((g) => ({ kind: g.userData.piece.kind, want: [g.userData.piece.w, g.userData.piece.h, g.userData.piece.d], got: size(g) })),
      lights: this.pickables.map((p) => ({ ...p.userData.ref, got: size(p.userData.obj) })),
    };
  }

  // Screen position (client px) of a room point in mm: for automated checks.
  screenAt(p) {
    const v = this.at(p.x / 1000, p.y / 1000, p.z / 1000).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  // Screen box (client px) of a track or light, for placing the toolbar beside it.
  screenBox(ref) {
    const proxy = ref && this.pickables.find((p) => same(p.userData.ref, ref));
    if (!proxy) return null;
    const box = new THREE.Box3().setFromObject(proxy.userData.obj);
    const r = this.renderer.domElement.getBoundingClientRect();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const v = new THREE.Vector3(x, y, z).project(this.camera);
      if (v.z > 1) return null; // behind the camera
      const sx = r.left + ((v.x + 1) / 2) * r.width, sy = r.top + ((1 - v.y) / 2) * r.height;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    return { x0, y0, x1, y1 };
  }

  screenOf(ref) {
    const proxy = this.pickables.find((p) => same(p.userData.ref, ref));
    if (!proxy) return null;
    const v = proxy.position.clone().project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  // JPEG still of the current view, rendered now (the drawing buffer is preserved).
  snapshot() {
    this.hideNearWalls();
    this.renderer.render(this.scene, this.camera);
    try { return this.renderer.domElement.toDataURL('image/jpeg', 0.85); } catch { return ''; }
  }

  isBlank() {
    const probe = document.createElement('canvas');
    probe.width = 64; probe.height = 64;
    const g = probe.getContext('2d');
    g.drawImage(this.renderer.domElement, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data;
    let min = 765, max = 0;
    for (let i = 0; i < d.length; i += 4) {
      const v = d[i] + d[i + 1] + d[i + 2];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return max - min < 30;
  }
}
