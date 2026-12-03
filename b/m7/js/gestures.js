import { moveTrackTo, dropLight, addLightAt, lightRefusal, addTrack, surfaceSize, fitTrack } from '../../js/m7/layout.js';
import { defaultFinish, placeLight, markManual } from './lights-step.js';
import { variantByCode } from '../../js/m7/catalog.js';
// A track moved so its centre is at (u, v) on `surface`; a joined shape moves as a whole on its
// own surface (shared core: moveTrackTo, moveShape).
export const moveItem=(L,id,surface,u,v)=>moveTrackTo(L,id,surface,u,v);
export function dropCard(L,target,code,finish){
 if(!target)return {layout:L,notice:'Drag a light onto the ceiling or a wall'};
 if(!target.track)return dropLight(L,target.surface,target.u,target.v,code,finish);
 const refusal=lightRefusal(L,target.track,code);if(refusal)return {layout:L,notice:refusal};
 const t=L.tracks.find(t=>t.id===target.track),v=variantByCode(code).variant;
 if(!Number.isFinite(target.offset))return {...placeLight(L,t.id,code,defaultFinish(t,v)),trackId:t.id};
 const result=addLightAt(L,t.id,code,defaultFinish(t,v),target.offset);
 return {...result,layout:result.id?markManual(result.layout,t.id):result.layout,trackId:t.id};
}
// One more track like it, beside it on its surface (40 cm away; on a wall, below it if there is
// room), with copies of its lights. Never joined to anything.
export function copyTrack(L,id){
 const t=L.tracks.find(x=>x.id===id);if(!t)return {layout:L};
 const size=surfaceSize(L,t.surface),side=t.axis==='u'?'v':'u',step=t.surface!=='ceiling'&&side==='v'?-400:400;
 const fits=n=>n>=100&&n<=size[side]-100,at=fits(t[side]+step)?t[side]+step:t[side]-step;
 const made=addTrack(L,{surface:t.surface,type:t.type,lengthMm:t.lengthMm,finish:t.finish});
 let layout={...made.layout,tracks:made.layout.tracks.map(x=>x.id===made.id?{...t,id:made.id,links:[],[side]:Math.round(at)}:x)};
 for(const lamp of L.lights.filter(l=>l.track===id)){const r=addLightAt(layout,made.id,lamp.code,lamp.finish,lamp.offsetMm);if(r.id)layout={...r.layout,lights:r.layout.lights.map(x=>x.id===r.id?{...lamp,id:r.id,track:made.id}:x)};}
 return {layout:fitTrack(layout,made.id),trackId:made.id};
}
