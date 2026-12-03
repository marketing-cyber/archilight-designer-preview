import { ROOMS, clampSize } from '../../js/rooms.js';
import { emptyLayout, resizeRoom } from '../../js/m7/layout.js';
export const STEPS = ['Your room', 'Your track', 'Your lights', 'Your list'];
export const stepIndex = n => Math.max(0, Math.min(3, Math.trunc(Number(n) || 0)));
export const initialLayout = () => emptyLayout('living', ROOMS.living.size);
export const setRoomSize = (L, size) => resizeRoom(L, clampSize(size));
export function setPreset(L, key) {
  if (!ROOMS[key]) return L;
  const [length,width,height] = ROOMS[key].size;
  const resized=setRoomSize(L,{length,width,height});
  return {...resized, room:{...resized.room,key}};
}
export function setMaterials(L, ceiling, walls) {
  return {...L, room:{...L.room,
    ceiling:['plasterboard','concrete','timber'].includes(ceiling)?ceiling:L.room.ceiling,
    walls:['plasterboard','masonry'].includes(walls)?walls:L.room.walls}};
}
export function addOpening(L, {kind='window',wall='n',widthMm=1200,startMm=500,sillMm=900,heightMm=1200}) {
  if (!['n','e','s','w'].includes(wall)) return L;
  const finite=(v,f)=>Number.isFinite(Number(v))?Number(v):f;
  const span=['n','s'].includes(wall)?L.room.length:L.room.width;
  const width=Math.max(100,Math.min(span,finite(widthMm,1200)));
  const u0=Math.max(0,Math.min(span-width,finite(startMm,500)));
  const v0=kind==='door'?0:Math.max(0,Math.min(L.room.height-100,finite(sillMm,900)));
  const v1=Math.min(L.room.height,v0+Math.max(100,finite(heightMm,1200)));
  return {...L,room:{...L.room,openings:[...L.room.openings,{kind:kind==='door'?'door':'window',wall,u0,u1:u0+width,v0,v1}]}};
}
