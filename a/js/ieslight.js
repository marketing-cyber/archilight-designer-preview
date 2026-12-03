// A three.js spot light shaped by an IES profile: the whole falloff lives in a projected
// profile texture (the spot's own cone is opened wide and hard so it never attenuates twice).
// three.js only projects `map` for shadow-casting spot lights, so these lights cast shadows.
import * as THREE from 'three';

const SIZE = 128;
const textures = new Map();

const coneOf = (profile) => (Math.min(89, 1.25 * (profile.field / 2)) * Math.PI) / 180;

// Radial texture: value at radius ρ (0…1 of the cone's tan) = I(θ) / peak, linear (not sRGB).
function profileTexture(profile) {
  const key = `${profile.file}|${profile.field}`;
  if (textures.has(key)) return textures.get(key);
  const half = coneOf(profile), tanH = Math.tan(half);
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = ((x + 0.5) / SIZE) * 2 - 1, dy = ((y + 0.5) / SIZE) * 2 - 1;
      const rho = Math.hypot(dx, dy);
      let v = 0;
      if (rho <= 1) {
        const deg = (Math.atan(rho * tanH) * 180) / Math.PI;
        const i = Math.floor(deg), t = deg - i;
        v = ((profile.curve[i] ?? 0) * (1 - t) + (profile.curve[i + 1] ?? 0) * t) / profile.peak;
        // Fade the last few percent to zero at the cone's rim (no hard edge; the 10 % field edge sits inside ρ ≈ 0.8).
        const fade = Math.min(1, Math.max(0, (1 - rho) / 0.15));
        v *= fade * fade * (3 - 2 * fade);
      }
      const o = (y * SIZE + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = Math.round(Math.min(1, Math.max(0, v)) * 255);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, SIZE, SIZE);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.userData.shared = true;
  textures.set(key, tex);
  return tex;
}

// `scale` multiplies the peak candela (number of heads × emitters × dimmer level).
export function iesSpot(profile, color, scale = 1) {
  const s = new THREE.SpotLight(color, profile.peak * scale, 0, coneOf(profile), 0, 2);
  s.map = profileTexture(profile);
  s.castShadow = true;
  s.shadow.mapSize.set(256, 256);
  s.shadow.bias = -0.0005;
  s.shadow.camera.near = 0.05;
  return s;
}
