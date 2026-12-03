import { icon, iconButton, roomPicture, ROOM_WORDS, typeIconName } from '../../js/m7/icons.js';
import { infoButton, initPopovers, closePopover } from '../../js/m7/popover.js';
import { lengthLimit, resizeEnd, roomFitNotice } from './room-bounds.js';
import { MOUNT_CARDS, SHAPE_CARDS, mountDrawing, shapeDrawing } from '../../js/m7/drawings.js';
import { moveItem, dropCard, copyTrack } from './gestures.js';
import { photoFor } from '../../js/m7/photos.js';
import { choices, duplicateLight, evenlySpace, defaultFinish, placeLight, movePlacedLight } from './lights-step.js';
import { listData, shareUrl, openLink, quoteText, ENQUIRY_URL } from './list-step.js';
import { variantByCode } from '../../js/m7/catalog.js';
import { removeLight, setLightDrop } from '../../js/m7/layout.js';
import { ROOMS, LIMITS } from '../../js/rooms.js';
import { TRACKS } from '../../js/m7/catalog.js';
import { check } from '../../js/m7/rules.js';
import { removeTrack, moveTrack, moveShape, runs, setTrackLength, setTrackType, turnTrack } from '../../js/m7/layout.js';
import { STEPS, initialLayout, setPreset, setRoomSize, setMaterials, addOpening, stepIndex } from './room-step.js';
import { drawTrack, addShape } from './track-step.js';
initPopovers();
// Sticky bars: the footer (Back / Next) always, the 3D preview on a phone. Their heights become the
// page's scroll-padding (b.css), so focus, scrollIntoView and popovers stay clear of both.
if(window.ResizeObserver){const root=document.documentElement.style,watch=(sel,v)=>{const el=document.querySelector(sel);if(el)new ResizeObserver(()=>root.setProperty(v,`${Math.round(el.getBoundingClientRect().height)}px`)).observe(el);};watch('.preview','--preview-h');watch('body>footer','--footer-h');}
const $=id=>document.getElementById(id);
let L=initialLayout(),step=0,selected=null,scene=null,drawing=false,start=null,notice='',retry=null,surface='ceiling',type='M7A',finish='F09';
// Undo: render() records each change of L (drags commit once, on release).
let shown=null,undo=[],redo=[],renderedStep=null;
let kind='spot',linkNotice='',selectedLight=null;
if(location.hash){const loaded=openLink(location.href);L=loaded.layout;linkNotice=loaded.notice||'';}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const wallNames={n:'North wall',e:'East wall',s:'South wall',w:'West wall'};
const surfaceName=s=>s==='ceiling'?'Ceiling':wallNames[s.slice(5)];
const options=(items,value)=>items.map(([v,name])=>`<option value="${v}" ${v===value?'selected':''}>${name}</option>`).join('');
const select=(id,label,items,value)=>`<label>${label}<select id="${id}">${options(items,value)}</select></label>`;
const number=(id,label,value,min,max,inc=.1)=>`<label>${label}<input id="${id}" aria-label="${esc(({length:'Room length in metres',width:'Room width in metres',height:'Room height in metres'})[id]||label)}" type="number" value="${value}" min="${min}" max="${max}" step="${inc}"></label>`;
const photo=(model,finish,name)=>{const url=photoFor(model,finish);return url?`<img class="light-thumb" src="../${esc(url)}" alt="${esc(name)}" loading="lazy" draggable="false">`:'';};
const bind=(id,event,fn)=>$(id)?.addEventListener(event,fn);
function go(n){closePopover();toolbarPicked=false;selectedLight=null;linkNotice='';step=stepIndex(n);drawing=false;start=null;notice='';retry=null;render();if(step===1||step===2)scene?.frameTrack(selected,{zoom:true});else scene?.reset();}
const FITTING=Object.fromEntries(MOUNT_CARDS.map(c=>[c.type,c.name]));
let day=true,toolbarPicked=false,pickHintShown=false,lastTrack=null;
// The Lights panel keeps the last track used after the 3D pick is cleared (empty click, Esc).
const listTrack=()=>{const ids=L.tracks.map(t=>t.id);if(ids.includes(selected))lastTrack=selected;return ids.includes(lastTrack)?lastTrack:ids[0]||null;};
function pick(id,light=null){selected=id||null;selectedLight=light;toolbarPicked=!!id;drawing=false;if(id&&!pickHintShown){notice='Double-click a track to see its lights up close.';pickHintShown=true;}render();}
addEventListener('keydown',e=>{if(e.key==='Escape'){toolbarPicked=false;selected=null;selectedLight=null;render();}});
const mountCards=(value,attr)=>`<div class="cards drawing-cards">${MOUNT_CARDS.map(c=>`<div class="fitting-choice"><button ${attr}="${c.type}" aria-pressed="${c.type===value}">${mountDrawing(c.type)}<b>${c.name}</b><span class="chosen" aria-hidden="true">${c.type===value?icon('check'):''}</span></button>${infoButton(`${attr}-${c.type}`,`About ${c.name}`,esc(c.line))}</div>`).join('')}</div>`;
const swatch=(finish,label='Finish')=>`<span class="finish-dot" role="img" aria-label="${esc(label)}" title="${esc(label)}" style="background:${/white/i.test(label)?'#fff':/bronze|copper/i.test(label)?'#987553':/steel/i.test(label)?'#999': '#1b1b1b'}"></span>`;
const trackRow=(t,i)=>`<div class="track-row"><button class="track-pick" data-track="${t.id}" aria-label="Edit track ${i+1}, ${esc(surfaceName(t.surface))}, ${t.lengthMm/1000} metres" aria-pressed="${t.id===selected}">${mountDrawing(t.type)}<b>${t.lengthMm/1000} m</b>${swatch(t.finish,t.finish==='F04'?'White':'Black')}${icon('edit')}</button>${iconButton('remove',`Remove track ${i+1}`,`data-delete-track="${t.id}"`)}</div>`;
// retry(fitMm) re-runs the refused action at the longest length that fits.
function apply(result,again=null,zoom=true){L=result.layout;notice=result.notice||'';retry=result.fitMm&&again?()=>apply(again(result.fitMm)):null;if(result.ids?.length)selected=result.ids[0];if(result.trackId)selected=result.trackId;render();if((step===1||step===2)&&!drawing)scene?.frameTrack(selected,{zoom});}
function roomPanel(){
  const r=L.room;
  return `<div class="room-tiles">${Object.entries(ROOMS).map(([key,room])=>`<button data-preset="${key}" aria-label="${esc(room.label)}" aria-pressed="${r.key===key}"><img src="${roomPicture(key,'../')}" width="240" height="160" alt=""><span>${ROOM_WORDS[key]||esc(room.label)}</span></button>`).join('')}</div>
  <details><summary>${icon('size')} ${r.length/1000} × ${r.width/1000} × ${r.height/1000} m</summary>
  <div class="fields three">${number('length','L (m)',r.length/1000,...LIMITS.side)}${number('width','W (m)',r.width/1000,...LIMITS.side)}${number('height','H (m)',r.height/1000,...LIMITS.height)}</div>
  <div class="fields">${select('ceiling','Ceiling material',[['plasterboard','Plasterboard'],['concrete','Concrete'],['timber','Timber']],r.ceiling)}${select('walls','Wall material',[['plasterboard','Plasterboard'],['masonry','Brick or concrete']],r.walls)}</div>
  </details><details><summary>Windows & doors · ${r.openings.length}</summary>${infoButton('openings','About windows and doors','Mark openings so we can check wall tracks. Distances run from the left end of each wall when you face it from inside.')}
  <div class="fields">${select('opening-kind','Opening',[['window','Window'],['door','Door']],'window')}${select('opening-wall','On which wall?',Object.entries(wallNames),'n')}
  ${number('opening-start','From left end (m)',.5,0,30)}${number('opening-width','Width (m)',1.2,.1,30)}${number('opening-sill','Bottom above floor (m)',.9,0,6)}${number('opening-height','Opening height (m)',1.2,.1,6)}</div>
  <button id="add-opening">+ Add opening</button>
  ${r.openings.map((o,i)=>`<div class="row"><span>${o.kind==='door'?'Door':'Window'} · ${wallNames[o.wall]}<small>${(o.u1-o.u0)/1000} m wide, ${o.u0/1000} m from left</small></span>${iconButton('remove',`Remove opening ${i+1}`,`data-opening="${i}"`)}</div>`).join('')}</details>`;
}
function trackPanel(){
 const t=L.tracks.find(t=>t.id===selected);
 return `${infoButton('track-help','About tracks','Choose a shape or mark two points. New tracks start at 2 m; tracks use whole 1 m pieces. Drawing snaps to 5 cm and follows the nearest straight direction. Drag a shape to move all its sides together. Drag a round end to resize. L shapes and rectangles go on the ceiling. Ceiling to wall meets the wall chosen in Build on, or the north wall. Shapes keep your fitting and colour. Clearances of 10 cm from walls, 30 cm from openings and 2.1 m head height are assumptions for Archilight to confirm. Warnings do not stop you continuing.')}
 <h2>How it is fitted</h2>${mountCards(type,'data-mount')}
 <h2>Track colour</h2><div class="colour-swatches">${[['F09','Black'],['F04','White']].map(([code,name])=>`<button data-track-colour="${code}" aria-pressed="${finish===code}"><span style="background:${code==='F09'?'#1b1b1b':'#fff'}"></span>${name}</button>`).join('')}</div>
 <h2>Shape</h2><div class="cards drawing-cards">${SHAPE_CARDS.map(c=>`<button data-shape="${c.shape}">${shapeDrawing(c.shape)}<b>${c.name}</b></button>`).join('')}</div>
 <button id="draw" class="${drawing?'draw-active':''}">${drawing?'Cancel drawing':'Draw with two points'}</button>
 ${drawing?`<p>${start?'Mark the end.':'Mark the start in the preview.'}</p>`:''}
 <details><summary>Exact position</summary>${select('surface','Build on',[['ceiling','Ceiling'],...Object.entries(wallNames).map(([k,v])=>[`wall-${k}`,v])],surface)}<p class="muted">Across is measured from the left. On a wall, up is the height above the floor. On the ceiling, up runs across the room width.</p><div class="fields">${number('start-u','Start across (m)',.5,0,30,.05)}${number('start-v','Start up (m)',.5,0,30,.05)}${number('end-u','End across (m)',2.5,0,30,.05)}${number('end-v','End up (m)',.5,0,30,.05)}</div><button id="draw-exact">Add this line</button></details>
 <h2>Your tracks</h2>${L.tracks.map(trackRow).join('')}
 ${t?`<div class="card"><h2>Edit track ${L.tracks.indexOf(t)+1}</h2>${mountCards(t.type,'data-edit-mount')}<details><summary>Exact position</summary><div class="fields">${number('track-u','Across from left (m)',t.u/1000,0,30,.05)}${number('track-v',t.surface==='ceiling'?'Across room (m)':'Height from floor (m)',t.v/1000,0,30,.05)}${number('track-length','Track length (m)',t.lengthMm/1000,1,Math.max(1,lengthLimit(L,t.id).max/1000),1)}${t.type==='M7H'?number('track-drop','Track hangs down (cm)',t.dropMm/10,10,200,1):''}</div></details></div>`:''}
`;
}
function render(){
 const openDetails=renderedStep===step?[...document.querySelectorAll('#panel details')].map(d=>d.open):[];
 const focused=document.activeElement?.id;
 closePopover();
 if(shown&&L!==shown){undo.push(shown);if(undo.length>50)undo.shift();redo=[];}
 shown=L;$('undo').disabled=!undo.length;
 const issues=check(L);
 $('steps').innerHTML=STEPS.map((label,i)=>`<button data-step="${i}" ${i===step?'aria-current="step"':''}><b>${i+1}</b>${icon(['room','track','lights','list'][i])}<span>${label}</span></button>`).join('');
 $('step-count').innerHTML=`<b>${step+1}</b>${icon(['room','track','lights','list'][step])}`;$('heading').textContent=STEPS[step];
 $('progress').textContent=`${step+1} of 4`;$('back').disabled=step===0;$('next').disabled=step===3;
 $('next').textContent=step===2?'Your list':'Next';
 $('panel').innerHTML=step===0?roomPanel():step===1?trackPanel():step===2?lightsPanel():listPanel();
 document.querySelectorAll('#panel details').forEach((d,i)=>{if(openDetails[i])d.open=true;});renderedStep=step;
 // The step's own (i) sits beside its heading, not on a line of its own.
 {const w=$('panel').querySelector(':scope>.pop-wrap:first-child');if(w)$('heading').append(w);}
 $('issue-count').textContent=issues.length?`${issues.length} ${issues.length===1?'thing':'things'} to check`:'No checks needed';
 $('notice').innerHTML=notice?esc(notice)+(retry?` <button id="use-fit">Use this length</button>`:''):'';
 bind('use-fit','click',()=>retry?.());
 $('link-notice').textContent=linkNotice;
 $('warnings').innerHTML=issues.length?`<h2>Things to check (${issues.length})</h2>${issues.map(i=>`<p><b>${i.severity==='problem'?'Check':'Tip'}${i.where.track?` · Track ${L.tracks.findIndex(t=>t.id===i.where.track)+1}`:''}:</b> ${esc(i.message)} <button data-fix="${i.where.light?2:1}" data-fix-track="${esc(i.where.track||'')}">Fix</button></p>`).join('')}`:'';
 $('room-caption').textContent=`${L.room.length/1000} × ${L.room.width/1000} m · ${L.room.height/1000} m high`;
 $('scene-help').textContent=notice|| (drawing?'Tap two points on the chosen surface. Drag to pan.':selected?'Drag to move':'Drag a light into the room');
 scene?.update(L,{surface,drawing,selected,selectedLight,issues,start,day});
 renderToolbar();
 document.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>go(+b.dataset.step));
 bind('return-track','click',()=>go(1));
 // Native number fields stay editable; buttons offer generous, labelled step controls.
 document.querySelectorAll('#panel input[type=number]').forEach(input=>{
   const wrapper=document.createElement('span');wrapper.className='number-stepper';input.before(wrapper);wrapper.append(input);
   for(const [direction,text] of [[-1,'−'],[1,'+']]){const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-label',`${direction<0?'Decrease':'Increase'} ${input.closest('label').firstChild.textContent.trim()}`);b.title=b.getAttribute('aria-label');b.setAttribute('data-tip','');if(input.id==='track-length'&&direction>0){const limit=lengthLimit(L,selected);b.disabled=limit.full;b.title=limit.full?limit.why:'';}b.onclick=()=>{direction<0?input.stepDown():input.stepUp();input.dispatchEvent(new Event('change',{bubbles:true}));};direction<0?wrapper.prepend(b):wrapper.append(b);}
 });
 if(focused)document.getElementById(focused)?.focus({preventScroll:true});
 if(step===0)bindRoom();if(step===1)bindTrack();if(step===2)bindLights();if(step===3)bindList();
 document.querySelectorAll('[data-fix]').forEach(b=>b.onclick=()=>{selected=b.dataset.fixTrack||selected;go(+b.dataset.fix);});
}
function lightsPanel(){

 if(!L.tracks.some(t=>t.id===selected)){selected=null;selectedLight=null;toolbarPicked=false;}
 const tid=listTrack(),t=L.tracks.find(t=>t.id===tid),cards=choices(t?.type||'M7A',kind);
 return `${infoButton('lights-help','About lights','Choose a model or drag it onto a track, ceiling or wall. New lights spread evenly until one is moved by hand. Models with unconfirmed codes are omitted. Beam and light colour use catalogue defaults. Archilight will confirm options, pendant shortening, minimum 10 cm drop and 2.1 m head height. Light levels are estimates.')}${select('light-track','Track',L.tracks.map((t,i)=>[t.id,`Track ${i+1} · ${t.lengthMm/1000} m`]),tid)}<div class="category-chips">${[['spot','Spot'],['linear','Linear'],['pendant','Pendant'],['wallwasher','Wall wash'],['other','Other']].map(([key,label])=>`<button data-kind="${key}" aria-pressed="${kind===key}">${icon(typeIconName(key))}${label}</button>`).join('')}</div>
 <h2>Lights on this track</h2>${L.lights.some(l=>l.track===tid)?`<button id="space-lights">${icon('even')} Space evenly</button>`:'<p class="muted">Choose a light below.</p>'}
 ${L.lights.filter(l=>l.track===tid).map(l=>{const {family:f,variant:v}=variantByCode(l.code);return `<div class="card" id="light-${l.id}">${photo(v.model,l.finish,f.name)}<div class="light-summary"><button data-edit-light="${l.id}" aria-label="Edit ${esc(f.name)}" title="Edit ${esc(f.name)}"><span>${esc(f.name)}</span>${icon('edit','','edit-cue')}</button><span class="quantity">${iconButton('minus',`Remove one ${f.name}`,`data-remove-light="${l.id}"`)}<span aria-label="Quantity">1</span>${iconButton('plus',`Add one ${f.name}`,`data-duplicate="${l.id}"`)}</span>${swatch(l.finish,v.finishes.find(x=>x.code===l.finish)?.name||l.finish)}</div>${selectedLight===l.id?`<div class="light-editor">${select('finish-'+l.id,'Colour',v.finishes.map(x=>[x.code,x.name]),l.finish).replace('<select ',`<select data-light-finish="${l.id}" `)}<label>Position along track (cm)<input data-position="${l.id}" type="range" min="0" max="${t.lengthMm/10}" step="1" value="${Math.round(l.offsetMm/10)}"></label><details><summary>Exact position</summary><label>Exact position (cm)<input data-exact="${l.id}" type="number" value="${Math.round(l.offsetMm)/10}" step="1"></label></details>${f.type==='pendant'?`<label>Hangs down (cm)<input data-drop="${l.id}" type="number" min="10" max="${v.dropMm/10}" step="1" value="${Math.round(l.dropMm/10)}"></label>`:''}${f.adjustable?`<label>Aim<select data-aim="${l.id}">${options([['down','Straight down'],['wall','Towards the nearest wall']],l.aim)}</select></label><label>Tilt (degrees)<input data-tilt="${l.id}" type="range" min="0" max="90" value="${l.tiltDeg}"></label>`:''}</div>`:''}</div>`;}).join('')}
 <h2>Add a light</h2>
 <div class="cards">${cards.map(({family:f,variant:v})=>`<div class="card" data-drag-code="${v.code}">${photo(v.model,defaultFinish(t,v),f.name)}<b>${esc(f.name)}</b><small>${v.watts} W</small>${infoButton('model-'+v.code,`About ${f.name} ${v.model}`,`${esc(v.model)} · ${esc(v.code)}<br>${v.lengthMm/10} cm · ${v.beamDeg?`${esc(v.beamDeg)}°`:'Catalogue beam'} · ${esc(Array.isArray(v.cct)?v.cct.join(' / '):v.cct??2700)} K<br>${esc(v.finishes.map(f=>f.name).join(', '))}<br>Archilight will confirm options.`)}<input id="colour-${v.code}" type="hidden" value="${defaultFinish(t,v)}">${iconButton('plus',`Add ${f.name} ${v.model}`,`data-add-light="${v.code}"`)}</div>`).join('')}</div>
`;
}
function bindLights(){
 document.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{kind=b.dataset.kind;render();});
 document.querySelectorAll('[data-edit-light]').forEach(b=>b.onclick=()=>{const l=L.lights.find(l=>l.id===b.dataset.editLight);if(l)pick(l.track,l.id);});
 bind('light-track','change',e=>{pick(e.target.value);});bind('light-kind','change',e=>{kind=e.target.value;render();});
 document.querySelectorAll('[data-drag-code] select').forEach(e=>e.onchange=()=>{const card=e.closest('[data-drag-code]'),img=card.querySelector('img');if(img)img.src='../'+photoFor(card.dataset.dragCode,e.value);});
 document.querySelectorAll('[data-add-light]').forEach(b=>b.onclick=()=>{const code=b.dataset.addLight;const tid=listTrack();apply(dropCard(L,tid?{track:tid}:{surface:'ceiling',u:L.room.length/2,v:L.room.width/2},code,$('colour-'+code).value));});
 document.querySelectorAll('[data-light-finish]').forEach(e=>e.onchange=()=>{L={...L,lights:L.lights.map(l=>l.id===e.dataset.lightFinish?{...l,finish:e.value}:l)};render();});
 bind('space-lights','click',()=>apply(evenlySpace(L,listTrack())));
 for(const [attr,fn] of [['position',(id,v)=>movePlacedLight(L,id,v*10)],['exact',(id,v)=>movePlacedLight(L,id,v*10)],['drop',(id,v)=>setLightDrop(L,id,v*10)]])document.querySelectorAll(`[data-${attr}]`).forEach(e=>e.onchange=()=>{if(Number.isFinite(+e.value))L=fn(e.dataset[attr],+e.value);render();});
 for(const attr of ['aim','tilt'])document.querySelectorAll(`[data-${attr}]`).forEach(e=>e.onchange=()=>{L={...L,lights:L.lights.map(l=>l.id===e.dataset[attr]?{...l,[attr==='aim'?'aim':'tiltDeg']:attr==='aim'?e.value:+e.value}:l)};render();});
 document.querySelectorAll('[data-duplicate]').forEach(b=>b.onclick=()=>apply(duplicateLight(L,b.dataset.duplicate)));
 document.querySelectorAll('[data-remove-light]').forEach(b=>b.onclick=()=>{L=removeLight(L,b.dataset.removeLight);render();});
 document.querySelectorAll('[data-drag-code]').forEach(bindCardDrag);

}
function listPanel(){const d=listData(L),target=ROOMS[L.room.key]?.lux||150,ratio=d.stats.avg/target,word=!L.lights.length?'Empty':ratio<.8?'Dim':ratio>1.5?'Bright':'Comfortable';return `<div class="level-row">${icon('sun')}<meter min="0" max="2" low=".8" high="1.5" optimum="1" value="${Math.min(2,ratio)}" aria-label="Estimated light level">${word}</meter><b>${word}</b>${infoButton('level','About the light level',esc(d.level)+' This estimate uses ceiling-height, downward lighting. Wall lights, aim and hanging height need checking by Archilight.')}</div><div class="quote-row"><details><summary>${icon('parts')} ${d.parts.reduce((n,p)=>n+p.qty,0)} parts</summary>${d.parts.map(p=>`<div class="card"><b>${p.qty} × ${esc(p.name)}</b>${p.code?`<small>${esc(p.code)}</small>`:''}<p>${esc(p.why)}</p></div>`).join('')||'<p>Add a track.</p>'}<p>Tracks cannot be cut. Power limits, supply models, suspension spacing and clearances need confirmation by Archilight.</p></details><button id="ask-quote" class="primary">Get a quote</button>${infoButton('quote','About your quote','We copy your list and open the enquiry form. Paste it in and send it. Nothing is sent until you do.')}</div><details id="enquiry-details"><summary>Share & enquiry list</summary><label>Share this room<input id="share-url" readonly value="${esc(shareUrl(L,location.href))}"></label><button id="copy-link">Copy share link</button><p><a href="${ENQUIRY_URL}" target="_blank" rel="noopener">Open the enquiry form</a></p><label>Your enquiry list<textarea id="quote-text" rows="10" readonly>${esc(quoteText(L,location.href))}</textarea></label></details>`;}
function bindList(){bind('copy-link','click',async()=>{try{await navigator.clipboard.writeText(shareUrl(L,location.href));notice='Share link copied.';}catch{notice='Copy the share link from the field above.';}render();});bind('ask-quote','click',async()=>{const copying=navigator.clipboard?.writeText(quoteText(L,location.href));const w=window.open(ENQUIRY_URL,'_blank');if(w)w.opener=null;let copied=false;try{await copying;copied=!!copying;}catch{}notice=copied?(w?'List copied. Paste it into the enquiry form in the new tab.':'List copied. Open the enquiry form with the link below and paste it in.'):`Your browser blocked copying. Copy the enquiry list below and paste it into the form${w?' in the new tab':''}.`;render();if(!copied){$('enquiry-details').open=true;$('quote-text')?.select();}});}
function bindRoom(){
 document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{const before=L;L=setPreset(L,b.dataset.preset);notice=roomFitNotice(before,L);render();scene?.reset();});
 bind('preset','change',e=>{const before=L;L=setPreset(L,e.target.value);notice=roomFitNotice(before,L);render();scene?.reset();});
 for(const id of ['length','width','height'])bind(id,'change',()=>{
   const before=L;L=setRoomSize(L,Object.fromEntries(['length','width','height'].map(k=>[k,$(k).value])));notice=roomFitNotice(before,L);render();scene?.reset();
 });
 for(const id of ['ceiling','walls'])bind(id,'change',()=>{L=setMaterials(L,$('ceiling').value,$('walls').value);render();});
 bind('opening-kind','change',()=>{const door=$('opening-kind').value==='door';$('opening-sill').value=door?0:.9;$('opening-sill').disabled=door;$('opening-height').value=door?2:1.2;$('opening-width').value=door?.8:1.2;});
 bind('add-opening','click',()=>{L=addOpening(L,{kind:$('opening-kind').value,wall:$('opening-wall').value,startMm:+$('opening-start').value*1000,widthMm:+$('opening-width').value*1000,sillMm:+$('opening-sill').value*1000,heightMm:+$('opening-height').value*1000});render();});
 document.querySelectorAll('[data-opening]').forEach(b=>b.onclick=()=>{L={...L,room:{...L.room,openings:L.room.openings.filter((_,i)=>i!==+b.dataset.opening)}};render();});
}
// A refused line can be redrawn from the same start at the longest length that fits.
function drawAndOffer(a,b){
 const axis=Math.abs(b.u-a.u)>=Math.abs(b.v-a.v)?'u':'v',from=b[axis]<a[axis]?b:a;
 apply(drawTrack(L,surface,a,b,{type,finish}),fit=>drawTrack(L,surface,from,{...from,[axis]:from[axis]+fit},{type,finish}));
}
function bindTrack(){
 document.querySelectorAll('[data-delete-track]').forEach(b=>b.onclick=()=>{L=removeTrack(L,b.dataset.deleteTrack);if(selected===b.dataset.deleteTrack)selected=null;render();});
 bind('surface','change',e=>{surface=e.target.value;start=null;render();if(drawing)scene?.frameSurface(surface);});
 document.querySelectorAll('[data-mount]').forEach(b=>b.onclick=()=>{type=b.dataset.mount;render();});
 document.querySelectorAll('[data-edit-mount]').forEach(b=>b.onclick=()=>{L=setTrackType(L,selected,b.dataset.editMount);render();});
 document.querySelectorAll('[data-track-colour]').forEach(b=>b.onclick=()=>{finish=b.dataset.trackColour;render();});
 document.querySelectorAll('[data-shape]').forEach(b=>b.onclick=()=>{drawing=false;start=null;const shape=b.dataset.shape;apply(addShape(L,shape,{surface,type,finish,lengthMm:2000}),fit=>addShape(L,shape,{surface,type,finish,lengthMm:fit}));});
 bind('draw','click',()=>{drawing=!drawing;start=null;notice='';render();if(drawing)scene?.frameSurface(surface);else scene?.reset();});
 bind('draw-exact','click',()=>drawAndOffer({u:+$('start-u').value*1000,v:+$('start-v').value*1000},{u:+$('end-u').value*1000,v:+$('end-v').value*1000}));
 document.querySelectorAll('[data-track]').forEach(b=>b.onclick=()=>{pick(b.dataset.track);});
 // A joined shape moves as a whole here too.
 for(const id of ['track-u','track-v'])bind(id,'change',()=>{const u=+$('track-u').value*1000,v=+$('track-v').value*1000,t=L.tracks.find(t=>t.id===selected);if(t&&Number.isFinite(u)&&Number.isFinite(v))L=runs(L).some(g=>g.length>1&&g.includes(t.id))?moveShape(L,t.id,u-t.u,v-t.v):moveTrack(L,t.id,u,v);render();});
 bind('track-length','change',e=>{L=setTrackLength(L,selected,+e.target.value*1000);render();});
 bind('track-finish','change',e=>{L={...L,tracks:L.tracks.map(t=>t.id===selected?{...t,finish:e.target.value}:t)};render();});
 bind('track-drop','change',e=>{L={...L,tracks:L.tracks.map(t=>t.id===selected?{...t,dropMm:Math.max(100,Math.min(2000,(+e.target.value||10)*10))}:t)};render();});
 bind('remove-track','click',()=>{L=removeTrack(L,selected);selected=null;render();});
}
function renderToolbar(){
 const bar=$('item-toolbar'),t=L.tracks.find(t=>t.id===selected),l=L.lights.find(l=>l.id===selectedLight);
 if(!t||drawing||!toolbarPicked){bar.hidden=true;return;}
 // Newly shown: invisible until the 3D view places it next to the item (a quick second click must not land on its old spot).
 if(bar.hidden){bar.style.visibility='hidden';bar.classList.add('aside');}bar.hidden=false;
 const finishes=l?variantByCode(l.code).variant.finishes:TRACKS.find(x=>x.type===t.type).finishes;
 bar.innerHTML=`${!l?iconButton('even','Turn track','data-tool="turn"'):''}${iconButton('parts','Copy item','data-tool="copy"')}${iconButton('colour','Colour','data-tool="colour" aria-expanded="false"')}${iconButton('remove','Remove item','data-tool="remove"')}<span id="finish-swatches" hidden>${finishes.map(f=>`<button data-swatch="${esc(f.code)}" aria-label="${esc(f.name)}" style="border-bottom:5px solid ${/white/i.test(f.name)?'#eee':'#222'}">${esc(f.name)}</button>`).join('')}</span>`;
 if(!bar.dataset.guarded){bar.dataset.guarded='true';bar.addEventListener('pointerdown',e=>{bar._pressed=e.target.closest('button');});bar.addEventListener('click',e=>{const ok=!e.detail||bar._pressed===e.target.closest('button');bar._pressed=null;if(!ok){e.preventDefault();e.stopImmediatePropagation();}},true);}
 bar.querySelector('[data-tool="turn"]')?.addEventListener('click',()=>apply(turnTrack(L,t.id)));
 bar.querySelector('[data-tool="copy"]').onclick=()=>apply(l?duplicateLight(L,l.id):copyTrack(L,t.id));
 bar.querySelector('[data-tool="remove"]').onclick=()=>{L=l?removeLight(L,l.id):removeTrack(L,t.id);selectedLight=null;toolbarPicked=false;if(!l)selected=null;render();};
 bar.querySelector('[data-tool="colour"]').onclick=e=>{const sw=$('finish-swatches');sw.hidden=!sw.hidden;e.currentTarget.setAttribute('aria-expanded',String(!sw.hidden));};
 bar.querySelectorAll('[data-swatch]').forEach(b=>b.onclick=()=>{L=l?{...L,lights:L.lights.map(x=>x.id===l.id?{...x,finish:b.dataset.swatch}:x)}:{...L,tracks:L.tracks.map(x=>x.id===t.id?{...x,finish:b.dataset.swatch}:x)};render();});
}
function bindCardDrag(card){
 let drag=null,timer;
 // No native image or text drag: it would cancel the pointer drag on a mouse.
 card.ondragstart=e=>e.preventDefault();
 card.onpointerdown=e=>{if(e.target.closest('button,select,input,.pop')||e.button!==0)return;drag={x:e.clientX,y:e.clientY,id:e.pointerId,ready:e.pointerType!=='touch',active:false};timer=setTimeout(()=>{if(drag){drag.ready=true;card.style.touchAction='none';}},180);};
 card.onpointermove=e=>{if(!drag)return;const d=Math.hypot(e.clientX-drag.x,e.clientY-drag.y);if(!drag.ready&&d>8){clearTimeout(timer);drag=null;return;}if(!drag.ready||d<6)return;drag.active=true;card.setPointerCapture(e.pointerId);e.preventDefault();scene?.previewCard(e,card.dataset.dragCode,$('colour-'+card.dataset.dragCode).value);};
 const stop=(e,cancel=false)=>{clearTimeout(timer);card.style.touchAction='';if(drag?.active){if(!cancel)scene?.dropCard(e,card.dataset.dragCode,$('colour-'+card.dataset.dragCode).value);scene?.clearGhost();}drag=null;};
 card.addEventListener('touchmove',e=>{if(drag?.ready)e.preventDefault();},{passive:false});
 card.onpointerup=e=>stop(e);card.onpointercancel=e=>stop(e,true);
}
$('issue-count').onclick=()=>$('warnings').scrollIntoView({behavior:'smooth',block:'center'});
$('back').onclick=()=>go(step-1);$('next').onclick=()=>go(step+1);
$('day-evening').onclick=()=>{day=!day;$('day-evening').textContent=day?'Day':'Evening';$('day-evening').setAttribute('aria-pressed',String(!day));render();};
$('reset-view').onclick=()=>{if(drawing)scene?.frameSurface(surface);else scene?.reset();};
function restore(from,to){if(!from.length)return;to.push(L);L=shown=from.pop();notice='';retry=null;
 if(!L.tracks.some(t=>t.id===selected))selected=null;if(!L.lights.some(l=>l.id===selectedLight))selectedLight=null;render();}
$('undo').onclick=()=>restore(undo,redo);
addEventListener('keydown',e=>{if(!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=='z'||e.target.matches?.('input,select,textarea'))return;e.preventDefault();e.shiftKey?restore(redo,undo):restore(undo,redo);});
render();
// Room controls remain usable when WebGL or the external three.js module is unavailable.
import('./scene.js').then(({createScene})=>{
 scene=createScene($('scene'),point=>{
   if(!drawing)return;if(!start){start=point;notice='Start marked. Now mark the end point.';render();}
   else{const a=start;start=null;drawAndOffer(a,point);}
 },(id,light)=>{pick(id,light||null);},(id,offset)=>{L=movePlacedLight(L,id,offset);render();}, {
 move:(id,target,commit)=>{const r=moveItem(L,id,target.surface,target.u,target.v);if(commit)apply(r,null,false);return r;},
 card:(target,code,finish,commit)=>{const r=dropCard(L,target,code,finish);if(commit){selected=r.trackId||selected;selectedLight=r.lightId||r.id||null;apply(r,null,false);}return r;},
 hint:text=>{$('scene-help').textContent=text;},
 resize:(id,end,offset,commit)=>{const r=resizeEnd(L,id,end,offset);if(commit){L=r.layout;notice=r.notice;render();}return r;}
 });
 render();if(step===2)scene.frameTrack(selected,{zoom:true});else scene.reset();
 // For browser checks only.
 window.__b={get L(){return L;},get selected(){return selected;},screenAt:p=>scene.screenAt(p),hint:()=>$('scene-help').textContent};
}).catch(()=>{$('scene-status').textContent='The 3D preview could not load. You can still use the room controls, ready-made shapes and exact position fields.';});
