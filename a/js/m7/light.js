import { TRACKS, variantByCode } from './catalog.js';
import { pointOf, lightHeightMm } from './layout.js';
import { FITTING_FACTOR } from './constants.js';
export function lumensOf(variant) {
 return (variant.lumens ?? ((variant.lmPerW ?? 0) * variant.watts)) * FITTING_FACTOR;
}
// calc.js accepts x/y (metres), lm and beam. It currently assumes all sources are downward
// at room.height. z/aim/tilt are carried for a future height-aware calculator, not consumed
// by today's illuminanceGrid. Beam fallback 110 is an estimate for diffuse/unknown optics.
export function fixturesForCalc(L) {
 return L.lights.flatMap(l=>{
   const found=variantByCode(l.code),t=L.tracks.find(t=>t.id===l.track);
   if(!found||!t) return [];
   const a=pointOf(L,t,'start'),b=pointOf(L,t,'end'),f=l.offsetMm/t.lengthMm;
   const profile=TRACKS.find(s=>s.type===t.type);
   const below=t.surface==='ceiling' && profile.mounting!=='recessed'?profile.profile.h:0;
   return [{id:l.id,x:(a.x+(b.x-a.x)*f)/1000,y:(a.y+(b.y-a.y)*f)/1000,
     z:(a.z+(b.z-a.z)*f-below-lightHeightMm(l,found))/1000,
     lm:lumensOf(found.variant),beam:l.beamDeg??found.variant.beamDeg??found.variant.beamRangeDeg?.[0]??110,
     aim:l.aim,tiltDeg:l.tiltDeg,estimate:true}];
 });
}
