import { fitLoaded } from './room-bounds.js';
import { partsList } from '../../js/m7/bom.js';
import { check } from '../../js/m7/rules.js';
import { encodeLayout,decodeLayout } from '../../js/m7/layout.js';
import { fixturesForCalc } from '../../js/m7/light.js';
import { illuminanceGrid } from '../../js/calc.js';
import { ROOMS } from '../../js/rooms.js';
import { scheduleText, ENQUIRY_URL } from '../../js/schedule.js';
export { ENQUIRY_URL };
export function listData(L){const preset=ROOMS[L.room.key]||ROOMS.living;const room={length:L.room.length/1000,width:L.room.width/1000,height:L.room.height/1000,plane:preset.plane};const stats=illuminanceGrid(room,fixturesForCalc(L));return {parts:partsList(L),issues:check(L).map(i=>({...i,step:i.where.light?2:1})),level:!L.lights.length?'Add lights to see a light-level estimate.':`Estimated light level: ${stats.avg<preset.lux*.8?'A little dim':stats.avg>preset.lux*1.5?'Very bright':'Comfortable'} for this room.`,stats};}
export function shareUrl(L,base){const u=new URL(base);u.hash=`p=${encodeLayout(L)}`;return u.href;}
export function openLink(url){const p=new URL(url).hash.slice(1);const decoded=decodeLayout(new URLSearchParams(p).get('p')),fit=fitLoaded(decoded.layout);return {layout:fit.layout,notice:[decoded.notice,fit.notice].filter(Boolean).join(' ')};}
export function quoteText(L,base){const {parts,issues}=listData(L);const r=L.room;const text=scheduleText({room:ROOMS[r.key]?r.key:'living',size:{length:r.length/1000,width:r.width/1000,height:r.height/1000}},parts.map(p=>({qty:p.qty,name:p.name,sku:p.code,note:p.why})),shareUrl(L,base));return [text,...(issues.length?['','Things to check:',...issues.map(i=>i.message)]:[]),'','Light levels are estimates. Archilight will check the layout and installation assumptions.'].join('\n');}
