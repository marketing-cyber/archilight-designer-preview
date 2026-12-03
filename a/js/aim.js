// Pivot angles that point a KC track head along a direction. Pure — no three.js.
// GLB convention (agent-lab validation JSON): head aims +Z at yaw 0; tilt t is measured from straight
// down (0…90°), applied as rotation.x = −t on the tilt pivot; yaw turns about +Y on the rotation pivot.
// Optical axis = R_y(yaw) · R_x(−t) · (0, −1, 0) = (sin t · sin yaw, −cos t, sin t · cos yaw).
export function aimAngles(dir) {
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const x = dir.x / len, y = dir.y / len, z = dir.z / len;
  const tilt = Math.min(90, (Math.acos(Math.max(-1, Math.min(1, -y))) * 180) / Math.PI);
  const yaw = Math.hypot(x, z) < 1e-9 ? 0 : (Math.atan2(x, z) * 180) / Math.PI;
  return { yaw, tilt };
}
