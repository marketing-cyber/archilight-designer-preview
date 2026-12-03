// Three.js room: dollhouse cut-away (BackSide box), furniture, fittings, physically based lights,
// and direct editing — tap a fitting to select it, drag it along its surface. Dragging empty
// space orbits the camera.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { peakCandela, kelvinToRgb, clusterLights, groupAlong } from './calc.js';
import { iesFor } from './ies.js';
import { IES } from './ies-data.js';
import { iesSpot } from './ieslight.js';
import { footprint } from './beams.js';
import { decorById, lumensOf, WALL_FACES } from './decor.js';
import { productByHandle } from './plan.js';
import { decorModel, downlightModel, trackHeadModel, realModel, aimHead, hangHead, emittersOf } from './models.js';
import { GLB_HEADS } from './model-data.js';
import { buildShell, furnitureModel, contactShadow, backdrop, useStyle } from './interior.js';
import { wallFeatures } from './furniture.js';
import { endView } from './camera.js';
import { washDepth, washPeak, washProfile, washAlong } from './wash.js';

const EXPOSURE_K = 3;      // exposure = EXPOSURE_K / target lux
const NIGHT_FILL = 0.08;   // hemisphere fill at night, × target lux (enough to see the room with the lights off)
const EMPTY_FILL = 0.16;  // hemisphere fill for a room with no lights yet: dusk, dim but never black
const OFF_FILL = 0.3;     // lights chosen but switched off: enough to see every product's shape
const BOUNCE = 0.18;       // light bounced off walls and ceiling while the lights are on, × target lux
const WHITE_BALANCE = 0.5; // 0 = raw black-body colour, 1 = white; eyes adapt, so 3000K reads warm, not orange
const DAY_SKY = 0.45;       // daylight hemisphere, × target lux
const DAY_SUN = 0.5;
const DAY_ADAPT = 2.2;      // by day the eye adapts: exposure ÷ this, so lamps read as on but not glaring       // daylight directional, × target lux
const STONE_CAP = 0.55;    // alabaster: a soft glow that keeps its veining (it is lit through the stone, not a bare LED)
const GLOW_CAP = 1.4;      // brightest glow, in display units after exposure (keeps a warm tint, not flat white)
const MAX_DECOR_LIGHTS = 10; // beyond this, extra decorative fittings glow but cast no light (GPU limits)
const ACCENT = 0xbc603c;
const BEAM_LINE = 0x6f8a5c; // mid sage: beam coverage outlines, readable on pale walls and oak (not tone-mapped)
const MIN_PICK = 0.18;     // smallest tap target, metres
const COVE_FILL = 0.1;     // share of the strip's flux shown as direct light on the floor (the wash shows the wall)

// Wall faces: rotation that turns a model's +z toward the room, and which side the camera must be on to see it.
const WALL = {
  n: { rotY: 0 }, s: { rotY: Math.PI }, w: { rotY: Math.PI / 2 }, e: { rotY: -Math.PI / 2 },
};

export class View3D {
  constructor(host, handlers = {}) {
    this.host = host;
    this.on = handlers;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Only IES track lights cast shadows (three.js projects their profile texture through the shadow map).
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Shadows don't depend on the camera: render them only after the scene changes (rebuild).
    this.renderer.shadowMap.autoUpdate = false;
    host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = backdrop();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 300);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    // Once the customer turns the view, a resize keeps their view; until then it re-fits the room.
    this.userMoved = false;
    this.controls.addEventListener('start', () => { this.userMoved = true; });
    RectAreaLightUniformsLib.init();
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
    this.tops = [];
    this.raycaster = new THREE.Raycaster();
    this.beamLabel = document.createElement('div');
    this.beamLabel.className = 'beam-label';
    this.beamLabel.hidden = true;
    host.appendChild(this.beamLabel);
    this.bindPointer();
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.paused = false;
    const tick = () => {
      requestAnimationFrame(tick);
      if (this.paused) return; // hidden behind "My room photo": no GPU work
      this.controls.update();
      this.hideNearWalls();
      this.renderer.render(this.scene, this.camera);
      this.placeBeamLabel();
    };
    tick();
  }

  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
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

  resetView() {
    const { length: L, width: W, height: H } = this.input.room;
    this.frame(L, W, H);
  }

  frame(L, W, H) {
    const span = Math.max(L, W);
    let target, dist;
    if (this.input?.front === 'e') {
      // A corridor: a three-quarter view from its open end, a little to one side, looking down
      // its length; as close as it can be with the whole corridor in view (see camera.js).
      const v = endView(L, W, H, Math.max(0.2, this.camera.aspect), this.camera.fov);
      target = new THREE.Vector3(...v.target);
      this.camera.position.set(...v.eye);
      dist = this.camera.position.distanceTo(target);
    } else {
      // Straight in from the front, raised: the back wall faces you and both side walls show,
      // like a stage or a dollhouse. Far enough back that the whole room fits at this canvas shape.
      target = new THREE.Vector3(0, H * 0.35, -W * 0.1);
      const dir = new THREE.Vector3(0, H + span * 0.55 - H * 0.35, W * 0.6 + span * 1.05).normalize();
      dist = this.fitDistance(target, dir, L, W, H) * 1.06;
      this.camera.position.copy(target).addScaledVector(dir, dist);
    }
    this.controls.target.copy(target);
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.maxDistance = Math.max(span * 4, dist * 1.5);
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
    this.controls.update();
    this.userMoved = true;
  }

  // Camera distance along `dir` (target → camera) at which every corner of the room box is in view.
  fitDistance(target, dir, L, W, H) {
    const forward = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    const tanV = Math.tan((this.camera.fov * Math.PI) / 360);
    const tanH = tanV * Math.max(0.2, this.camera.aspect);
    let d = 0.5;
    for (const x of [-L / 2, L / 2]) for (const y of [0, H]) for (const z of [-W / 2, W / 2]) {
      const v = new THREE.Vector3(x, y, z).sub(target);
      const depth = v.dot(dir);
      d = Math.max(d, depth + Math.abs(v.dot(right)) / tanH, depth + Math.abs(v.dot(up)) / tanV);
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
        m.emissiveIntensity = intensity;
        // Lit alabaster shows its own glow; it barely reflects the lamp inside it (no blown-out face).
        if (m.userData.stone) m.color.set(m.userData.base).multiplyScalar(intensity > 0 ? 0.25 : 1);
      }
    });
  }

  addPickable(obj, ref) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3()).max(new THREE.Vector3(MIN_PICK, MIN_PICK, MIN_PICK));
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial());
    proxy.visible = false;
    proxy.position.copy(box.getCenter(new THREE.Vector3()));
    proxy.userData.ref = ref;
    proxy.userData.obj = obj;
    this.root.add(proxy);
    this.pickables.push(proxy);
    if (this.selected && this.selected.type === ref.type && this.selected.id === ref.id) {
      const helper = new THREE.Box3Helper(box.expandByScalar(0.02), ACCENT);
      this.root.add(helper);
    }
  }

  disposeGroup(g) {
    g.traverse((o) => {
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
    const st = useStyle(inp.roomType);
    this.scene.background = backdrop(...st.backdrop);
    const shell = buildShell(inp.room, wallFeatures(inp.roomType, inp.room, inp.furniture));
    this.walls = shell.walls;
    this.glass = shell.glass;
    this.staticRoot.add(shell.root);
    inp.furniture.forEach((f, i) => {
      const g = furnitureModel(f, inp.room, i + 1);
      g.userData.piece = f;
      g.position.copy(this.at(f.x, f.y, 0));
      this.staticRoot.add(g);
      if (f.kind !== 'rug') {
        const sh = contactShadow(f);
        sh.position.x = g.position.x;
        sh.position.z = g.position.z;
        this.staticRoot.add(sh);
      }
      g.traverse((o) => { if (o.userData.top) this.tops.push(o); if (o.isMesh && f.kind !== 'rug') o.castShadow = true; });
    });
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
  }

  rebuild() {
    const inp = this.input;
    if (!inp) return;
    const { length: L, width: W, height: H } = inp.room;
    const key = `${L}x${W}x${H}`;
    if (`${inp.front}|${key}` !== this.roomKey) { this.roomKey = `${inp.front}|${key}`; this.frame(L, W, H); }
    const staticKey = `${inp.roomType}|${key}`;
    if (staticKey !== this.staticKey) { this.staticKey = staticKey; this.buildStatic(); }

    this.disposeGroup(this.root);
    this.renderer.shadowMap.needsUpdate = true;
    this.pickables = [];
    this.coveStrips = [];
    this.beamSources = [];
    const t = inp.target;
    this.renderer.toneMappingExposure = EXPOSURE_K / (t * (this.light.day ? DAY_ADAPT : 1));
    const lv = (role) => this.light.levels[role] ?? 1;
    const tint = kelvinToRgb(this.light.cct || inp.cct).map((c) => c + (1 - c) * WHITE_BALANCE);
    const color = new THREE.Color().setRGB(...tint, THREE.SRGBColorSpace);
    // One stable callback, so a model still loading redraws the room once, not once per edit.
    const rebuildLater = (this.rebuildLater ||= () => this.rebuild());
    // Window: dusk blue at night, bright sky by day (in display units, like the glow).
    this.glass.emissive.set(this.light.day ? '#dfe8f0' : '#3a4a5e');
    this.glass.emissiveIntensity = (this.light.day ? 2.2 : 0.5) / this.renderer.toneMappingExposure;

    for (const d of inp.down) {
      const p = productByHandle(d.handle);
      const g = realModel(d.handle, rebuildLater) || downlightModel(p, inp.finish, { inCeiling: this.light.inCeiling });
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

    if (this.light.beams) this.drawBeams(inp);
    else this.beamLabel.hidden = true;

    // An empty room (no lights chosen yet) is shown at dusk, bright enough to see it, with no bounce.
    const switchedOn = Object.values(this.light.levels).some((x) => x > 0);
    const chosen = inp.down.length || inp.heads.length || inp.decor.length || inp.coveLmPerM;
    const anyLight = chosen && switchedOn;
    this.root.add(new THREE.HemisphereLight(0xffffff, 0x8d7b68, t * (this.light.day ? DAY_SKY : anyLight ? NIGHT_FILL : chosen ? OFF_FILL : EMPTY_FILL)));
    // Bounce light follows the layers that light the room most.
    const bounce = anyLight ? Math.max(lv('ambient'), 0.6 * lv('task'), 0.35 * lv('decor'), 0.3 * lv('accent')) : 0;
    if (bounce > 0) this.root.add(new THREE.HemisphereLight(color, color.clone().multiplyScalar(0.6), t * BOUNCE * bounce));
    if (this.light.day) {
      const sun = new THREE.DirectionalLight(0xfff4e0, t * DAY_SUN);
      sun.position.copy(this.at(-L, -W, H * 3));
      this.root.add(sun);
    }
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
    const hit = this.rayFrom(e).intersectObjects(this.pickables, false)[0];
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
      this.press = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
      if (!hit) return;
      const ref = hit.ref;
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
      if (e.target === el && e.pointerType === 'mouse' && !e.buttons) el.style.cursor = this.pick(e) ? 'grab' : '';
    });

    const end = (e) => {
      if (this.drag && e.pointerId === this.drag.pointerId) {
        const { ref, moved } = this.drag;
        this.drag = null;
        this.controls.enabled = true;
        el.style.cursor = '';
        if (moved) this.on.onDrop?.(ref);
        else this.on.onSelect?.(ref);
      } else if (this.press && e.pointerId === this.press.pointerId && e.target === el
        && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) < 4) {
        this.on.onSelect?.(null);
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

  screenOf(ref) {
    const proxy = this.pickables.find((p) => p.userData.ref.type === ref.type && p.userData.ref.id === ref.id);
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
