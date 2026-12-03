import { toolbarPosition } from './item-toolbar.js';
import { headAcrossMm, headTallMm, makeMarker, updateMarker, closeDistance } from '../../js/m7/markers.js';
import { clampTarget } from './room-bounds.js';
import { previewLighting } from './preview-lighting.js';
import * as THREE from 'three';
import { buildShell, furnitureModel, contactShadow, backdrop, useStyle } from '../../js/interior.js';
import { sceneRoom } from './scene-room.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { pointOf, NOTICES, isOutside } from '../../js/m7/layout.js';
import { gentleFrame } from '../../js/m7/view.js';
import { lumensOf } from '../../js/m7/light.js';
import { variantByCode } from '../../js/m7/catalog.js';
import { trackMesh, lightMesh } from '../../js/m7/models3d.js';
// Depth below the rail to the bottom of a fitting, in mm. Pendant size.h is drawn at the longest cable.
const hangMm=(found,l)=>found.family.type==='pendant'?found.variant.size.h-found.variant.dropMm+l.dropMm:found.variant.size.h;
// World axes follow the core: X length, Y width, Z height. All rendering is in metres.
export function createScene(host, onPoint, onSelect, onMoveLight, actions) {
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  // A neutral room reflection belongs only to fittings, preserving the existing room/pools.
  const pmrem=new THREE.PMREMGenerator(renderer),environment=new RoomEnvironment();
  const finishEnv=pmrem.fromScene(environment,.04).texture;environment.dispose();pmrem.dispose();
  function trueFinish(root){root.traverse(o=>{for(const m of [].concat(o.material||[])){
    if(m.isMeshStandardMaterial&&!m.polygonOffset){m.envMap=finishEnv;m.envMapIntensity=.55/renderer.toneMappingExposure;}
  }});return root;}
  host.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-label','Interactive 3D room. Use the exact position fields to edit tracks without a pointer.');
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(42,1,.01,200);
  camera.up.set(0,0,1);
  const controls=new OrbitControls(camera,renderer.domElement); controls.enableDamping=true;
  // Hemisphere lights face +Y by default; B is Z-up, so sky must come from above.
  const sky=new THREE.HemisphereLight(0xffffff,0x9c8971,1.2);sky.position.set(0,0,1);scene.add(sky);
  const sun=new THREE.DirectionalLight(0xffedd5,2); sun.position.set(3,-4,8); sun.castShadow=true; sun.shadow.mapSize.set(1024,1024); sun.shadow.camera.left=-20; sun.shadow.camera.right=20; sun.shadow.camera.top=20; sun.shadow.camera.bottom=-20; scene.add(sun);
  let group=new THREE.Group(),L,surface='ceiling',drawing=false,down=null,selected=null,selectedLight=null;
  scene.add(group);
  let ceilingMaterial=null,roomRoot=null,walls={},roomKey='',ease=null;
  function boundView(){
    if(!L)return;
    const p=clampTarget(L.room,controls.target),delta=new THREE.Vector3(p.x,p.y,p.z).sub(controls.target);
    controls.target.add(delta);camera.position.add(delta);
  }
  controls.addEventListener('change',boundView);
  controls.addEventListener('start',()=>{ease=null;});
  function glide(eye,target){ease={at:performance.now(),eye:camera.position.clone(),target:controls.target.clone(),to:eye.clone(),aim:target.clone()};}
  function interior(layout){
    const key=JSON.stringify(layout.room);if(key===roomKey)return;roomKey=key;
    if(roomRoot){roomRoot.traverse(o=>{if(!o.geometry?.userData.shared)o.geometry?.dispose();for(const m of [].concat(o.material||[]))if(!m.userData.shared)m.dispose();});scene.remove(roomRoot);}
    const r=layout.room,{size,furniture,features}=sceneRoom(r);
    useStyle(r.key);scene.background=backdrop('#eeeae3','#dcd7ce');
    // Downward-facing only: visible when looking up, open from above for the room view.
    const ceiling=new THREE.Mesh(new THREE.PlaneGeometry(size.length,size.width),
      (ceilingMaterial=new THREE.MeshStandardMaterial({color:0xf2f1ed,roughness:1,metalness:0})));
    ceiling.rotation.x=Math.PI/2;ceiling.position.y=size.height;
    const shell=buildShell(size,features);shell.root.add(ceiling);walls=shell.walls;roomRoot=new THREE.Group();roomRoot.add(shell.root);
    furniture.forEach((f,i)=>{const model=furnitureModel(f,size,i+1);model.userData.furniture=true;model.position.set(f.x-size.length/2,0,f.y-size.width/2);roomRoot.add(model);if(f.kind!=='rug'){const shadow=contactShadow(f);shadow.position.x=model.position.x;shadow.position.z=model.position.z;roomRoot.add(shadow);model.traverse(o=>{if(o.isMesh)o.castShadow=true;});}});
    roomRoot.traverse(o=>{if(o.isMesh)o.receiveShadow=true;});
    // Existing interiors use centred X / Y-up / Z-width. B uses X / Y-width / Z-up.
    roomRoot.rotation.x=Math.PI/2;roomRoot.scale.z=-1;roomRoot.position.set(size.length/2,size.width/2,0);scene.add(roomRoot);
  }
  const ray=new THREE.Raycaster(), pointer=new THREE.Vector2();
  const material=(colour,opacity=1)=>new THREE.MeshStandardMaterial({color:colour,transparent:opacity<1,opacity,side:THREE.DoubleSide});
  function clear() { group.traverse(o=>{if(o.isLight)o.shadow?.dispose();if(o.isSprite&&!o.userData.lightMarker)o.material.map?.dispose();o.geometry?.dispose();if(o.material)for(const m of [].concat(o.material)){if(!m.userData.shared)m.dispose();}});scene.remove(group);group=new THREE.Group();scene.add(group); }
  function label(text,position) {
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;
    const ctx=canvas.getContext('2d');
    ctx.font='28px Arial';ctx.fillStyle='#68715f';ctx.textAlign='center';ctx.fillText(text,128,42);
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(canvas),depthTest:true,transparent:true,opacity:.65}));
    sprite.position.set(...position);sprite.scale.set(.7,.175,1);group.add(sprite);
  }
  function update(layout,options={}) {
    L=layout;surface=options.surface??surface;drawing=!!options.drawing;selected=options.selected;selectedLight=options.selectedLight;
    controls.enableRotate=!drawing;
    controls.minDistance=.3;controls.maxDistance=Math.max(L.room.length,L.room.width,L.room.height)/1000*4*Math.max(1,1/camera.aspect);
    renderer.domElement.style.cursor=drawing?'crosshair':'grab';
    clear();const {length:a,width:b,height:c}=L.room,x=a/1000,y=b/1000,z=c/1000;
    interior(L);
    // Presentation lighting only; catalogue photometry and the light-level estimate are unchanged.
    const fill=previewLighting(L.room,options.day);
    sky.intensity=fill.sky;sky.color.setHex(fill.tint);sun.intensity=fill.sun;
    // Same albedo × upward illuminance / pi, confined to ceiling paint.
    // Exposure still applies normally, just as it did to the former upward fill.
    ceilingMaterial.emissive.copy(ceilingMaterial.color).multiplyScalar(fill.ceiling/Math.PI);
    label('North wall',[x/2,0,z*.6]);label('South wall',[x/2,y,z*.6]);
    label('East wall',[x,y/2,z*.6]);label('West wall',[0,y/2,z*.6]);
    if(drawing&&options.start) {
      const p=pointOf(L,{surface,axis:'u',u:options.start.u,v:options.start.v,lengthMm:0},'start');
      const marker=new THREE.Mesh(new THREE.SphereGeometry(.065,16,12),material(0xbc603c));
      marker.position.set(p.x/1000,p.y/1000,p.z/1000);group.add(marker);
    }
    for(const t of L.tracks) {
      const start=pointOf(L,t,'start'),end=pointOf(L,t,'end');
      const a=new THREE.Vector3(start.x,start.y,start.z).multiplyScalar(.001),b=new THREE.Vector3(end.x,end.y,end.z).multiplyScalar(.001);
      const mesh=trueFinish(trackMesh(THREE,t));if(isOutside(L,t))mesh.traverse(o=>{for(const m of [].concat(o.material||[])){m.color?.setHex(0xd34c3c);}});const along=b.clone().sub(a).normalize();
      const down=t.surface==='ceiling'?new THREE.Vector3(0,0,-1):({ 'wall-n':new THREE.Vector3(0,1,0),'wall-s':new THREE.Vector3(0,-1,0),'wall-e':new THREE.Vector3(-1,0,0),'wall-w':new THREE.Vector3(1,0,0) }[t.surface]);
      const up=down.clone().negate(),across=new THREE.Vector3().crossVectors(up,along).normalize();
      mesh.setRotationFromMatrix(new THREE.Matrix4().makeBasis(along,across,up));mesh.position.copy(a.clone().add(b).multiplyScalar(.5)); group.add(mesh);
      for(const l of L.lights.filter(l=>l.track===t.id)){
        const found=variantByCode(l.code);if(!found)continue;
        const lamp=trueFinish(lightMesh(THREE,found.family,found.variant,l.finish,l.dropMm));
        lamp.quaternion.copy(mesh.quaternion);lamp.position.copy(a.clone().lerp(b,l.offsetMm/t.lengthMm));
        lamp.position.addScaledVector(down,(['M7E','M7T'].includes(t.type)?0:({M7A:20,M7H:50}[t.type]||0))/1000);
        lamp.traverse(o=>{if(o.isMesh){o.castShadow=true;o.userData.light=l.id;o.userData.track=t.id;}});group.add(lamp);
        const target=new THREE.Mesh(new THREE.SphereGeometry(.075,12,8),new THREE.MeshBasicMaterial({visible:false}));target.position.copy(lamp.position);target.userData.light=l.id;target.userData.track=t.id;group.add(target);
        const marker=makeMarker(THREE,{acrossM:headAcrossMm(found)/1000,picked:l.id===selectedLight});
        marker.position.copy(lamp.position).addScaledVector(down,(hangMm(found,l)-headTallMm(found)/2)/1000);group.add(marker);
        // Real-size fittings illuminate the floor and furniture, including wall-mounted rails.
        const beam=found.variant.beamDeg??found.variant.beamRangeDeg?.[0]??110,lumens=lumensOf(found.variant);
        if(L.lights.indexOf(l)>=12)continue;
        const depth=hangMm(found,l);
        const spot=new THREE.SpotLight(0xffe4be,lumens/(2*Math.PI*(1-Math.cos(beam*Math.PI/360))),0,Math.min(1.3,beam*Math.PI/360),.65,2);
        spot.position.copy(lamp.position).addScaledVector(down,depth/1000+.015);spot.target.position.copy(spot.position).addScaledVector(down,3);
        spot.castShadow=L.lights.indexOf(l)<4;spot.shadow.mapSize.set(512,512);spot.shadow.bias=-.0003;group.add(spot,spot.target);
      }
      // A generous transparent hit volume keeps a 13 mm rail selectable.
      const hit=new THREE.Mesh(new THREE.BoxGeometry(t.lengthMm/1000,.09,.09),new THREE.MeshBasicMaterial({visible:false}));
      hit.position.copy(mesh.position);hit.quaternion.copy(mesh.quaternion);hit.userData.track=t.id;group.add(hit);
      const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([a,b]),new THREE.LineBasicMaterial({color:options.issues?.some(i=>i.where.track===t.id)?0xcf633c:t.id===selected?0xbc603c:0x68715f}));group.add(line);
      for(const p of [a,b]){const dot=new THREE.Mesh(new THREE.SphereGeometry(.018,12,8),material(t.id===selected?0xbc603c:0x68715f));dot.position.copy(p);if(t.id===selected){dot.scale.setScalar(3);dot.userData.track=t.id;dot.userData.end=p===b;}group.add(dot);}
      if(t.type==='M7H')for(const p of [a,b]){const top=p.clone();top.z=z;group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([p,top]),new THREE.LineBasicMaterial({color:0x60686b})));}
    }
  }
  function reset(){if(!L)return;controls.minDistance=.3;camera.up.set(0,0,1);const x=L.room.length/1000,y=L.room.width/1000,z=L.room.height/1000;const d=Math.max(x,y,z)*Math.max(1,1/camera.aspect);glide(new THREE.Vector3(x/2+d*.95,y/2+d*1.1,z/2+d*.85),new THREE.Vector3(x/2,y/2,z/2));}
  function frameSurface(next) {
    if(!L)return;surface=next;const x=L.room.length/1000,y=L.room.width/1000,z=L.room.height/1000;
    // Stand back just far enough for the chosen surface to fill the view (phones are wide and short).
    const [w,h]={ceiling:[x,y],'wall-n':[x,z],'wall-s':[x,z],'wall-e':[y,z],'wall-w':[y,z]}[next],t=Math.tan(camera.fov*Math.PI/360);
    const d=Math.max(h/2/t,w/2/(t*camera.aspect))*1.12;
    const poses={ceiling:[[x/2,y/2,z+d],[x/2,y/2,z]],'wall-n':[[x/2,d,z/2],[x/2,0,z/2]],'wall-s':[[x/2,y-d,z/2],[x/2,y,z/2]],'wall-e':[[x-d,y/2,z/2],[x,y/2,z/2]],'wall-w':[[d,y/2,z/2],[0,y/2,z/2]]};
    const [eye,target]=poses[next];camera.up.set(0,next==='ceiling'?1:0,next==='ceiling'?0:1);ease=null;camera.position.set(...eye);controls.target.set(...target);controls.update();
  }
  function cast(e){camera.updateMatrixWorld();group.updateMatrixWorld(true);const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);ray.setFromCamera(pointer,camera);}
  const ghost=new THREE.Group();scene.add(ghost);
  const toolbar=()=>document.getElementById('item-toolbar');
  function clearGhost(){if(toolbar())toolbar().style.visibility='';while(ghost.children.length){const o=ghost.children[0];o.geometry?.dispose();o.material?.dispose();ghost.remove(o);}}
  // Room point (m, world) on a surface -> that surface's (u, v) mm.
  function uvOf(face,p){
    const {length:x,width:y}=L.room;
    const u=face==='ceiling'||face==='wall-n'?p.x*1000:face==='wall-s'?x-p.x*1000:face==='wall-e'?p.y*1000:y-p.y*1000;
    return {u,v:(face==='ceiling'?p.y:p.z)*1000};
  }
  const wallSeen=face=>{const x=L.room.length/1000,y=L.room.width/1000,c=camera.position;return {'wall-n':c.y>0,'wall-s':c.y<y,'wall-e':c.x<x,'wall-w':c.x>0}[face];};
  // What is under the pointer: a track (unless skipTracks) or the ceiling or a wall { surface, u, v }.
  // Walls hidden from the camera never count. From above, the ceiling is open: a wall wins where it
  // shows, except its top 50 cm, which counts as the ceiling beside it (unless it is `current`).
  function targetAt(e,skipTracks=false,current=null,only=null){
    const rect=renderer.domElement.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)return null;
    cast(e);const hit=skipTracks?null:ray.intersectObjects(group.children,true).find(h=>h.object.userData.track);
    if(hit){const t=L.tracks.find(t=>t.id===hit.object.userData.track),a=pointOf(L,t,'start'),b=pointOf(L,t,'end'),start=new THREE.Vector3(a.x,a.y,a.z).multiplyScalar(.001),dir=new THREE.Vector3(b.x-a.x,b.y-a.y,b.z-a.z).normalize();
      const offset=hit.point.clone().sub(start).dot(dir)*1000;return {surface:t.surface,track:t.id,offset,u:t.u+(t.axis==='u'?offset:0),v:t.v+(t.axis==='v'?offset:0)};}
    const {length:x,width:y,height:z}=L.room,planes={ceiling:[new THREE.Vector3(0,0,1),-z/1000],'wall-n':[new THREE.Vector3(0,1,0),0],'wall-s':[new THREE.Vector3(0,1,0),-y/1000],'wall-e':[new THREE.Vector3(1,0,0),-x/1000],'wall-w':[new THREE.Vector3(1,0,0),0]},hits=[];
    for(const [face,args] of Object.entries(planes)){
      if(drawing&&face!==surface)continue;
      if(only&&face!==only)continue;
      if(face!=='ceiling'&&!drawing&&!only&&!wallSeen(face))continue;
      const p=new THREE.Vector3();if(!ray.ray.intersectPlane(new THREE.Plane(...args),p))continue;
      const {u,v}=uvOf(face,p),w=['wall-e','wall-w'].includes(face)?y:x,h=face==='ceiling'?y:z;
      if(u>=0&&u<=w&&v>=0&&v<=h)hits.push({surface:face,u,v,d:ray.ray.origin.distanceTo(p)});
    }
    hits.sort((a,b)=>a.d-b.d);
    if(camera.position.z*1000>z&&!drawing&&!only){
      const wall=hits.find(h=>h.surface!=='ceiling'&&(h.v<z-500||h.surface===current));
      if(wall)return wall;
    }
    if(hits[0]||drawing||only)return hits[0]||null;
    // Nothing else under the pointer: the floor counts as the ceiling above it.
    const f=new THREE.Vector3();
    if(ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),f)&&f.x>=0&&f.x*1000<=x&&f.y>=0&&f.y*1000<=y)return {surface:'ceiling',u:f.x*1000,v:f.y*1000};
    return null;
  }
  function showGhost(result,target){
    clearGhost();if(!target)return;
    if(toolbar())toolbar().style.visibility='hidden'; // out of the way while dragging
    const refused=result.layout===L,colour=refused?0xd34c3c:0x79aa89;
    // Before release, say what letting go will do (the notice says what has been done).
    actions.hint(refused?(result.notice||'This item cannot go here'):result.notice===NOTICES.newTrack?'Release to add it on a new 1 m track.':result.notice?`${result.notice} Release to place here.`:'Release to place here.');
    const size=target.surface==='ceiling'?[L.room.length,L.room.width]:[['wall-e','wall-w'].includes(target.surface)?L.room.width:L.room.length,L.room.height];
    const corners=[[0,0],[size[0],0],[size[0],size[1]],[0,size[1]]].map(([u,v])=>{const p=pointOf(L,{surface:target.surface,axis:'u',u,v,lengthMm:0},'start');return new THREE.Vector3(p.x,p.y,p.z).multiplyScalar(.001);});
    const outline=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(corners),new THREE.LineBasicMaterial({color:colour,transparent:true,opacity:.8,depthTest:false}));ghost.add(outline);
    const anchor=pointOf(L,{surface:target.surface,axis:'u',u:target.u,v:target.v,lengthMm:0},'start'),marker=new THREE.Mesh(new THREE.SphereGeometry(.09,12,8),new THREE.MeshBasicMaterial({color:colour,transparent:true,opacity:.65,depthTest:false}));marker.position.set(anchor.x/1000,anchor.y/1000,anchor.z/1000);ghost.add(marker);
    const tracks=result.layout===L?(down?.track?[{...L.tracks.find(t=>t.id===down.track),surface:target.surface,u:target.u-500,v:target.v}]:[{surface:target.surface,axis:'u',u:target.u-500,v:target.v,lengthMm:1000}]):result.layout.tracks.filter(t=>!L.tracks.includes(t));
    for(const t of tracks){const a=pointOf(result.layout,t,'start'),b=pointOf(result.layout,t,'end'),start=new THREE.Vector3(a.x,a.y,a.z).multiplyScalar(.001),end=new THREE.Vector3(b.x,b.y,b.z).multiplyScalar(.001);const mesh=new THREE.Mesh(new THREE.BoxGeometry(t.lengthMm/1000,.07,.07),new THREE.MeshBasicMaterial({color:colour,transparent:true,opacity:.7,depthTest:false}));mesh.position.copy(start.clone().add(end).multiplyScalar(.5));mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),end.sub(start).normalize());ghost.add(mesh);}
  }
  function previewCard(e,code,finish){const target=targetAt(e),r=actions.card(target,code,finish,false);showGhost(r,target);}
  function dropCard(e,code,finish){actions.card(targetAt(e),code,finish,true);clearGhost();}
  const canvas=renderer.domElement;
  // Capture before OrbitControls so picking an item never starts a camera orbit.
  canvas.addEventListener('pointerdown',e=>{cast(e);const hits=drawing?[]:ray.intersectObjects(group.children,true).filter(h=>h.object.userData.track),hit=hits.find(h=>h.object.userData.end!==undefined)||hits.find(h=>h.object.userData.light)||hits[0];down={x:e.clientX,y:e.clientY,track:hit?.object.userData.track,light:hit?.object.userData.light,end:hit?.object.userData.end};if(hit){const t=L.tracks.find(t=>t.id===down.track);down.grab=uvOf(t.surface,hit.point);down.current=t.surface;controls.enabled=false;canvas.setPointerCapture(e.pointerId);}},true);
  // Where a dragged track goes: on its own surface it moves with the pointer (grab point kept);
  // on another surface its centre goes under the pointer.
  function trackTarget(e,gesture){
    const t=L.tracks.find(t=>t.id===gesture.track),near=Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)<40;
    // The first 40 px stay on the track's own surface, so a short drag never jumps to the wall behind.
    const target=near?targetAt(e,true,null,t.surface):targetAt(e,true,gesture.current);if(!target)return null;gesture.current=target.surface;
    if(target.surface!==t.surface)return target;
    const c={u:t.u+(t.axis==='u'?t.lengthMm/2:0),v:t.v+(t.axis==='v'?t.lengthMm/2:0)};
    return {surface:t.surface,u:c.u+target.u-gesture.grab.u,v:c.v+target.v-gesture.grab.v};
  }
  function endOffset(e,t){
    cast(e);const a=pointOf(L,t,'start'),b=pointOf(L,t,'end'),start=new THREE.Vector3(a.x,a.y,a.z).multiplyScalar(.001),direction=new THREE.Vector3(b.x-a.x,b.y-a.y,b.z-a.z).normalize(),view=camera.getWorldDirection(new THREE.Vector3()),normal=view.clone().addScaledVector(direction,-view.dot(direction)).normalize(),p=new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal,start),p)?p.sub(start).dot(direction)*1000:null;
  }
  canvas.addEventListener('pointermove',e=>{
    if(!down?.track||Math.hypot(e.clientX-down.x,e.clientY-down.y)<6)return;
    if(down.light)return;
    if(down.end!==undefined){const t=L.tracks.find(t=>t.id===down.track),offset=endOffset(e,t);if(offset===null)return;
      const r=actions.resize(t.id,down.end,offset,false);showGhost(r,{surface:t.surface,u:t.u,v:t.v});actions.hint(r.notice||'Release to change the track length');return;}
    const target=trackTarget(e,down);if(!target){clearGhost();return;}
    showGhost(actions.move(down.track,target,false),target);
  });
  canvas.addEventListener('pointercancel',()=>{down=null;controls.enabled=true;clearGhost();});
  canvas.addEventListener('pointerup',e=>{
    if(!down)return;const gesture=down,moved=Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>6;down=null;controls.enabled=true;clearGhost();
    if(moved&&gesture.track){
      cast(e);const t=L.tracks.find(t=>t.id===gesture.track);
      if(gesture.light||gesture.end!==undefined){const offset=endOffset(e,t);if(offset!==null){if(gesture.light)onMoveLight(gesture.light,offset);else actions.resize(t.id,gesture.end,offset,true);}return;}
      const target=trackTarget(e,gesture);if(target)actions.move(gesture.track,target,true);return;
    }
    if(moved)return;
    if(!drawing){onSelect(gesture.track||null,gesture.light);return;}
    const target=targetAt(e);if(target)onPoint(target);
  });
  const centre=()=>{controls.minDistance=.3;reset();};
  function itemAt(e){cast(e);const hits=ray.intersectObjects(group.children,true).filter(h=>h.object.userData.track);return hits.find(h=>h.object.userData.light)||hits[0];}
  function closeUp(e){
    const hit=itemAt(e);if(!hit)return false;
    const t=L.tracks.find(t=>t.id===hit.object.userData.track),a=pointOf(L,t,'start'),b=pointOf(L,t,'end');
    const start=new THREE.Vector3(a.x,a.y,a.z).multiplyScalar(.001),end=new THREE.Vector3(b.x,b.y,b.z).multiplyScalar(.001);
    const lights=L.lights.filter(l=>l.track===t.id);
    const light=lights.find(l=>l.id===hit.object.userData.light)||lights.sort((l,r)=>start.clone().lerp(end,l.offsetMm/t.lengthMm).distanceTo(hit.point)-start.clone().lerp(end,r.offsetMm/t.lengthMm).distanceTo(hit.point))[0];
    let aim=hit.point.clone(),across=26;
    if(light){const found=variantByCode(light.code);across=headAcrossMm(found);aim=start.lerp(end,light.offsetMm/t.lengthMm).addScaledVector(downOf(t.surface),(hangMm(found,light)-headTallMm(found)/2)/1000);}
    const distance=Math.max(.04,closeDistance(camera.fov,host.clientHeight,across));controls.minDistance=Math.min(.3,distance*.8);
    glide(aim.clone().addScaledVector(camera.getWorldDirection(new THREE.Vector3()),-distance),aim);return true;
  }
  const empty=e=>{cast(e);return !ray.intersectObjects(group.children,true).some(h=>h.object.userData.track)&&!ray.intersectObjects(roomRoot?.children||[],true).some(h=>{let o=h.object;while(o){if(o.userData.furniture)return true;o=o.parent;}return false;});};
  canvas.addEventListener('dblclick',e=>{if(!drawing){if(closeUp(e)){e.preventDefault();}else if(empty(e)){e.preventDefault();centre();}}});
  let lastTap=null,touchStart=null;const touches=new Set();
  canvas.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch')return;touches.add(e.pointerId);touchStart=touches.size===1?{x:e.clientX,y:e.clientY,at:performance.now()}:null;});
  canvas.addEventListener('pointercancel',e=>{touches.delete(e.pointerId);touchStart=null;lastTap=null;});
  canvas.addEventListener('pointerup',e=>{if(e.pointerType!=='touch')return;touches.delete(e.pointerId);if(!touchStart||touches.size||performance.now()-touchStart.at>400||Math.hypot(e.clientX-touchStart.x,e.clientY-touchStart.y)>6||drawing){lastTap=null;return;}const now=performance.now();if(lastTap&&now-lastTap.at<350&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<24){if(!closeUp(e)&&empty(e))centre();lastTap=null;}else lastTap={at:now,x:e.clientX,y:e.clientY};});
  const chip=document.getElementById('centre-chip');if(chip)chip.onclick=centre;
  new ResizeObserver(()=>{const w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;if(L)controls.maxDistance=Math.max(L.room.length,L.room.width,L.room.height)/1000*4*Math.max(1,1/camera.aspect);camera.updateProjectionMatrix();}).observe(host);
  // The toolbar steps aside while the view moves; it comes back once the view settles, or at the
  // latest 0.6 s after letting go (the damped glide can drift on for seconds).
  let viewActive=false,lastMotion=0,lastEnd=0;const lastEye=new THREE.Vector3(),lastAim=new THREE.Vector3();
  const stepAside=(bar,away)=>{bar.style.visibility=away?'hidden':'';bar.classList.toggle('aside',away);};
  controls.addEventListener('start',()=>{viewActive=true;lastMotion=performance.now();if(toolbar())stepAside(toolbar(),true);});
  controls.addEventListener('end',()=>{viewActive=false;lastMotion=lastEnd=performance.now();});
  renderer.setAnimationLoop(()=>{
    if(ease){const t=Math.min(1,(performance.now()-ease.at)/900),k=t*t*(3-2*t);camera.position.lerpVectors(ease.eye,ease.to,k);controls.target.lerpVectors(ease.target,ease.aim,k);if(t===1)ease=null;}
    controls.update();boundView();
    if(L){const x=L.room.length/1000,y=L.room.width/1000;for(const [face,wall] of Object.entries(walls))wall.visible=drawing?surface==='wall-'+face:({n:camera.position.y>0,s:camera.position.y<y,e:camera.position.x<x,w:camera.position.x>0}[face]);}
    camera.updateMatrixWorld();group.updateMatrixWorld(true);
    group.children.filter(o=>o.userData.lightMarker).forEach(o=>updateMarker(THREE,camera,o,host.clientHeight));
    const moving=lastEye.distanceTo(camera.position)+lastAim.distanceTo(controls.target)>.002;
    if(moving)lastMotion=performance.now();lastEye.copy(camera.position);lastAim.copy(controls.target);
    const bar=toolbar(),t=L?.tracks.find(t=>t.id===selected);
    if(bar){const now=performance.now();stepAside(bar,Boolean(viewActive||ease||ghost.children.length||(now-lastMotion<140&&now-lastEnd<600)));}
    if(bar&&t&&!bar.hidden&&getComputedStyle(bar).position==='absolute'){
      const a=pointOf(L,t,'start'),b=pointOf(L,t,'end'),light=L.lights.find(l=>l.id===selectedLight);
      const base=light&&new THREE.Vector3(a.x,a.y,a.z).lerp(new THREE.Vector3(b.x,b.y,b.z),light.offsetMm/t.lengthMm).multiplyScalar(.001);
      // A light: where it meets the track and the bottom of its head, so the bar clears the whole head.
      const points=light?[base,base.clone().addScaledVector(downOf(t.surface),hangMm(variantByCode(light.code),light)/1000)]:[a,b].map(p=>new THREE.Vector3(p.x,p.y,p.z).multiplyScalar(.001));
      const rect=canvas.getBoundingClientRect(),parent=host.parentElement.getBoundingClientRect();
      const pixels=points.map(p=>p.project(camera)).map(p=>({x:(p.x+1)/2*rect.width,y:(1-p.y)/2*rect.height}));
      const pos=toolbarPosition(pixels,{width:rect.width,height:rect.height},{width:bar.offsetWidth,height:bar.offsetHeight});
      bar.style.left=rect.left-parent.left+pos.left+'px';bar.style.top=rect.top-parent.top+pos.top+'px';bar.style.bottom='auto';
    }
    const chip=document.getElementById('centre-chip');
    if(chip&&L){camera.updateMatrixWorld();let visible=0,total=0;
      for(let x=0;x<=4;x++)for(let y=0;y<=4;y++)for(let z=0;z<=2;z++){
        const p=new THREE.Vector3(L.room.length/1000*x/4,L.room.width/1000*y/4,L.room.height/1000*z/2).project(camera);total++;
        if(p.z>=-1&&p.z<=1&&Math.abs(p.x)<=1&&Math.abs(p.y)<=1)visible++;
      }chip.hidden=drawing||visible/total>=1/3;
    }
    renderer.render(scene,camera);
  });
  const downOf=s=>s==='ceiling'?new THREE.Vector3(0,0,-1):{'wall-n':new THREE.Vector3(0,1,0),'wall-s':new THREE.Vector3(0,-1,0),'wall-e':new THREE.Vector3(-1,0,0),'wall-w':new THREE.Vector3(1,0,0)}[s];
  function frameTrack(id,{zoom=false}={}){
    const t=L?.tracks.find(t=>t.id===id);if(!t){reset();return;}
    const a=pointOf(L,t,'start'),b=pointOf(L,t,'end');
    const points=[a,b].map(p=>new THREE.Vector3(p.x,p.y,p.z).multiplyScalar(.001));
    for(const light of L.lights.filter(l=>l.track===id)){const found=variantByCode(light.code);if(!found)continue;points.push(points[0].clone().lerp(points[1],light.offsetMm/t.lengthMm).addScaledVector(downOf(t.surface),hangMm(found,light)/1000));}
    // Calm: no move when it is on screen; otherwise slide (and with zoom, move nearer) without turning.
    const pose=gentleFrame(THREE,camera,controls.target,points,{zoom});if(pose)glide(pose.eye,pose.target);
  }
  // Room point (mm) to page pixels: for browser checks.
  function screenAt(p){const v=new THREE.Vector3(p.x/1000,p.y/1000,p.z/1000).project(camera),r=renderer.domElement.getBoundingClientRect();return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height};}
  return {previewCard,dropCard,clearGhost,update,reset:()=>{camera.up.set(0,0,1);reset();},frameSurface,frameTrack,screenAt};
}
