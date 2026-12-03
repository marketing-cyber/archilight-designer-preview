import { maxTrackLength, roundLength, setTrackLength, moveTrack, fitTracks } from '../../js/m7/layout.js';
export const fitNotice='A track was shortened or moved to fit the room.';
export const endStop=(surface,max)=>`${surface==='ceiling'?'The ceiling':'This wall'} ends here. Longest that fits: ${max/1000} m.`;
export function lengthLimit(L,id){const t=L.tracks.find(t=>t.id===id),max=maxTrackLength(L,id);return {max,full:!!t&&t.lengthMm>=max,why:t?endStop(t.surface,max):''};}
// Offset is measured from the original start; keep the opposite end fixed.
export function resizeEnd(L,id,end,offset){
 const t=L.tracks.find(t=>t.id===id);if(!t||!Number.isFinite(offset))return {layout:L};
 const raw=end?offset:t.lengthMm-offset,max=maxTrackLength(L,id,end?'start':'end');
 const len=Math.min(roundLength(raw),max||t.lengthMm),start=t[t.axis]+t.lengthMm-len;
 let layout=setTrackLength(L,id,len);
 if(!end)layout=moveTrack(layout,id,t.axis==='u'?start:t.u,t.axis==='v'?start:t.v);
 return {layout,notice:raw>max?endStop(t.surface,max):''};
}
export function fitLoaded(L){const r=fitTracks(L);return {layout:r.layout,notice:r.ids.length?fitNotice:''};}
export function roomFitNotice(before,after){return before.tracks.some(t=>{const n=after.tracks.find(n=>n.id===t.id);return n&&(n.u!==t.u||n.v!==t.v||n.lengthMm!==t.lengthMm);})?fitNotice:'';}
// World coordinates in metres, Z up.
export function clampTarget(room,p){return {x:Math.max(0,Math.min(room.length/1000,p.x)),y:Math.max(0,Math.min(room.width/1000,p.y)),z:Math.max(0,Math.min(room.height/1000,p.z))};}
