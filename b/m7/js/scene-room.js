import { furnitureFor, wallFeatures } from '../../js/furniture.js';

// Interior helpers use metres and plan coordinates, not each wall's inward-facing u.
export function sceneRoom(room) {
  const size={length:room.length/1000,width:room.width/1000,height:room.height/1000};
  const furniture=furnitureFor(room.key,size);
  let features=wallFeatures(room.key,size,furniture);
  if(room.openings.length)features=features.filter(f=>!['window','door'].includes(f.kind));
  features.push(...room.openings.map(o=>{
    const centre=(o.u0+o.u1)/2000;
    const along=o.wall==='s'?size.length-centre:o.wall==='w'?size.width-centre:centre;
    return {kind:o.kind,face:o.wall,along,h:(o.v0+o.v1)/2000,w:(o.u1-o.u0)/1000,hgt:(o.v1-o.v0)/1000};
  }));
  return {size,furniture,features};
}
