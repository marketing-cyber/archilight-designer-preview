import { FAMILIES, variantByCode } from '../../js/m7/catalog.js';
import { addLight, moveLight } from '../../js/m7/layout.js';
// Track and fitting black codes differ (F09 versus F05/Q03/etc.). Match catalogue names.
export function defaultFinish(track,variant){
  const colour=track?.finish==='F04'?'white':'black';
  return variant.finishes.find(f=>f.name.toLowerCase().replace(/^matte? /,'')===colour)?.code??variant.finishes[0].code;
}
export function placeLight(L,track,code,finish){
  const found=variantByCode(code);
  const result=addLight(L,track,code,finish??(found?defaultFinish(L.tracks.find(t=>t.id===track),found.variant):undefined));
  if(!result.id||L.tracks.find(t=>t.id===track)?.byHand||!L.lights.some(l=>l.track===track))return result;
  // Keep the existing spatial order; the newly added light goes last.
  const order=[...L.lights.filter(l=>l.track===track).sort((a,b)=>a.offsetMm-b.offsetMm).map(l=>l.id),result.id];
  return {...result,...evenlySpace(result.layout,track,order)};
}
export function choices(type,kind){return FAMILIES.filter(f=>f.compat.includes(type)&&(!kind||f.type===kind)).flatMap(family=>family.variants.filter(v=>v.code).map(variant=>({family,variant})));}
export function duplicateLight(L,id){const l=L.lights.find(l=>l.id===id);if(!l)return {layout:L};const result=placeLight(L,l.track,l.code,l.finish);return {...result,layout:{...result.layout,lights:result.layout.lights.map(x=>x.id===result.id?{...x,aim:l.aim,tiltDeg:l.tiltDeg,...(l.dropMm!=null?{dropMm:l.dropMm}:{})}:x)}};}
export function markManual(L,track){return {...L,tracks:L.tracks.map(t=>t.id===track?{...t,byHand:true}:t)};}
export function movePlacedLight(L,id,offset){const light=L.lights.find(l=>l.id===id);return light?markManual(moveLight(L,id,offset),light.track):L;}
export function evenlySpace(L,track,order){const t=L.tracks.find(t=>t.id===track),lights=L.lights.filter(l=>l.track===track).sort((a,b)=>order?order.indexOf(a.id)-order.indexOf(b.id):a.offsetMm-b.offsetMm);if(!t||!lights.length)return {layout:L};const widths=lights.map(l=>variantByCode(l.code).variant.lengthMm),total=widths.reduce((a,b)=>a+b,0);if(total>t.lengthMm)return {layout:L,notice:'These lights are too long for this track. Remove a light or choose a longer track.'};const gap=(t.lengthMm-total)/(lights.length+1),positions=new Map();let at=gap;lights.forEach((l,i)=>{positions.set(l.id,at+widths[i]/2);at+=widths[i]+gap;});return {layout:{...L,tracks:L.tracks.map(t=>t.id===track?{...t,byHand:false}:t),lights:L.lights.map(l=>positions.has(l.id)?{...l,offsetMm:positions.get(l.id)}:l)}};}
