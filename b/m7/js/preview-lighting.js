import { sceneRoom } from './scene-room.js';

// Visual fill only. Never used by the light-level estimate or catalogue photometry.
export function previewLighting(room, day=true) {
  const daylight=day&&sceneRoom(room).features.some(f=>f.kind==='window');
  // Evening: dimmer and warmer, as if the room's own lights were turned low; never black.
  return {sky:daylight?2.6:1.35,sun:daylight?3.2:0,ceiling:daylight?6:4,tint:daylight?0xffffff:0xffe4c4};
}
