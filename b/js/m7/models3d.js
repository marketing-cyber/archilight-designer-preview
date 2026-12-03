// Local axes: X along track, Y across it, -Z down. Dimensions and positions in mm.
// Fixture origin is the underside of the track. Adapter envelope is included in size.w;
// its visible 2 mm mounting plate sits below the origin, not inside the track channel.
import { TRACKS } from './catalog.js';
export const FINISH_COLOURS = { F04:'#f2f2ef', F09:'#1b1b1b', F05:'#1b1b1b',
 Q01:'#f2f2ef', Q03:'#1b1b1b', S01:'#f2f2ef', S02:'#1b1b1b', Y01:'#1b1b1b',
 Y14:'#89704c', Y12:'#b57958', Y15:'#a9abad', Y13:'#515253', Y09:'#c8a456', D05:'#bd8d80', D02:'#c5c9cc' };
const part = (shape,w,h,d,x,y,z,material='finish',extra={}) =>
 ({shape,size:[w,d,h],position:[x,y,z],material,...extra});
const box = (w,h,d,x=0,y=0,z=-h/2,mat='finish') => part('box',w,h,d,x,y,z,mat);
const cyl = (w,h,d,x,y,z,mat='finish',top=1) => part('cylinder',w,h,d,x,y,z,mat,{top});
export function trackParts(track) {
 const spec=TRACKS.find(t=>t.type===track.type);
 if (!spec) throw new RangeError('Unknown track type');
 const {w,h}=spec.profile, len=track.lengthMm, wall=1.2;
 // Trimless wings reach the catalogue width; the central slot is 7 mm wide.
 const recessed=spec.mounting==='recessed', channel=recessed?13:w;
 const parts=[box(len,wall,w,0,0,-wall/2),
   box(len,h-wall,wall,0,-channel/2+wall/2,-(h+wall)/2),
   box(len,h-wall,wall,0,channel/2-wall/2,-(h+wall)/2)];
 if(recessed) parts.push(box(len,1,w,0,0,-h+.5));
 // Dark conductor strips inside the open channel.
 parts.push(box(len,1,1,0,-3,-h+2,'dark'),box(len,1,1,0,3,-h+2,'dark'));
 return parts;
}
// Round heads: disc or ball diameter read off the catalogue drawings (pages 96, 100, 106, 112).
const ROUND_HEAD = { to50:50, mars:50, to60:62, to80:80, 'to80-wallwasher':80 };
// Pendants: dropMm (optional) is the chosen cable length; without it the catalogue max is drawn.
export function lightParts(family,v,dropMm) {
 const {w,d}=v.size;
 const h=family.type==='pendant'&&Number.isFinite(dropMm)?v.size.h-v.dropMm+dropMm:v.size.h;
 const p=[box(w,2,Math.min(7,d))];
 const body=v.bodySize;
 const cylinder=(bw,bh,bd,z,mat='finish',top=1)=>p.push(cyl(bw,bh,bd,0,0,z,mat,top));
 const lens=(bw,bd,z)=>cylinder(bw,.6,bd,z,'lens');
 // Disc facing across the track (cylinder axis Y), lens on the -Y face.
 const faceDisc=(dia,thick,x,z,mat='finish')=>p.push(part('cylinder',dia,dia,thick,x,0,z,mat,{top:1,axis:'y'}));
 if (family.type==='pendant') {
   const bh=body?.h??(family.id==='luna-pendant'?d:179), drop=h-bh;
   cylinder(1,drop,1,-drop/2,'dark');
   if(family.id==='luna-pendant') p.push(part('sphere',d,bh,d,0,0,-drop-bh/2,'diffuser'));
   else if(family.id==='marmar') {
     // Capsule: aluminium upper half, marble lower half, round ends.
     const bw=body?.w??d, half=(bh-bw)/2;
     p.push(part('sphere',bw,bw,bw,0,0,-drop-bw/2));
     cylinder(bw,half,bw,-drop-bw/2-half/2);
     cylinder(bw,half,bw,-drop-bw/2-half*1.5,'diffuser');
     p.push(part('sphere',bw,bw,bw,0,0,-h+bw/2,'diffuser'));
   }
   else { cylinder(body?.w??d,bh,d,-drop-bh/2); lens((body?.w??d)*.8,d*.8,-h+.3); }
 } else if (family.id==='slash'||family.id==='slit') {
   p.push(box(w,h-2,d,0,0,-(h+2)/2));
   p.push(box(w-4,.6,d*.7,0,0,-h+.3,family.id==='slit'?'diffuser':'lens'));
 } else if (family.id==='luna') {
   p.push(part('sphere',d,h-2,d,0,0,-(h+2)/2,'diffuser'));
 } else if (ROUND_HEAD[family.id]) {
   const dia=ROUND_HEAD[family.id], stem=h-dia, zc=-stem-dia/2;
   if (family.id==='mars') {
     // Ball beside a side stem (drawing: 58 mm wide overall, ball 50 mm, 45 mm deep).
     p.push(box(6,stem+dia/2,6,-dia/2+1,0,-(stem+dia/2)/2));
     p.push(part('sphere',dia,dia,d,4,0,zc));
     faceDisc(dia*.45,.6,4,zc,'lens'); p.at(-1).position[1]=-d/2+.3;
   } else {
     if (stem>0) p.push(box(6,stem,Math.min(8,d),0,0,-stem/2));
     faceDisc(dia,d,0,zc);
     faceDisc(dia*.5,.6,0,zc,'lens'); p.at(-1).position[1]=-d/2+.3;
     if (family.id==='to80-wallwasher') { faceDisc(dia*.7,.6,0,zc,'diffuser'); p.at(-1).position[1]=-d/2+.4; }
   }
 } else if (family.id==='basilisk' && h>=40) {
   // Flat hinged slab, straight-down pose (page 124): 64 mm wide, 13 mm thick, hinge about 45 mm down.
   const bw=64, bd=Math.min(13,d), hinge=45;
   p.push(box(bw,hinge-1,bd,0,0,-(hinge-1)/2));
   p.push(box(bw,1,bd*.6,0,0,-hinge+.5,'dark'));
   p.push(box(bw,h-hinge,bd,0,0,-hinge-(h-hinge)/2));
   p.push(box(bw*.7,.6,bd*.5,0,0,-h+.3,'lens'));
 } else if (family.id==='nod') {
   // Round disc with a diffuser underneath (page 178).
   cylinder(d,h-2,d,-(h+2)/2); cylinder(d*.92,.6,d*.92,-h+.3,'diffuser');
 } else if (family.id==='cubilux') {
   // Square box with a 2 x 2 or 3 x 3 lens grid (page 142).
   const n=d>55?3:2, pitch=d/n;
   p.push(box(d,h-2,d,0,0,-(h+2)/2));
   for(let i=0;i<n;i++) for(let j=0;j<n;j++)
     p.push(cyl(pitch*.6,.6,pitch*.6,(i-(n-1)/2)*pitch,(j-(n-1)/2)*pitch,-h+.3,'lens'));
 } else if(family.id==='lotus'|| family.id==='basilisk') {
   const bw=body?.w??w;
   p.push(box(bw,h-2,d,0,0,-(h+2)/2));
   const n=family.id==='lotus'?Math.max(3,Math.round(bw/18)):4;
   for(let i=0;i<n;i++) p.push(cyl(Math.min(bw/n*.7,d*.65),.6,d*.65,(i-(n-1)/2)*bw/n,0,-h+.3,'lens'));
 } else if(family.id==='cone') {
   cylinder(d,h-2,d,-(h+2)/2,'finish',.08); lens(d*.86,d*.86,-h+.3);
 } else {
   const bh=family.id==='roller'?h-2:h*.73, bw=d, stem=h-bh;
   p.push(box(4,stem,d*.3,0,0,-stem/2));
   // Pivot 160: tube on a small knuckle below the stem (page 57).
   if(family.id==='pivot-160') p.push(part('cylinder',8,8,d*.9,0,0,-stem,'dark',{top:1,axis:'y'}));
   cylinder(bw,bh,d,-stem-bh/2);
   lens(bw*.8,d*.8,-h+.3);
   if(family.id==='pablo-s'||family.id==='pot') cylinder(bw*1.01,3,d,-h+3,'dark');
 }
 return p;
}
// Descriptors have no rotations: cylinder axis is Z unless axis:'y'; shapes scale to size.
export function boundingSizeMm(obj) {
 const parts=Array.isArray(obj)?obj:obj.userData?.m7Parts;
 if(!parts) throw new TypeError('Expected descriptors or an M7 model');
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(const p of parts) for(let i=0;i<3;i++) {
   lo[i]=Math.min(lo[i],p.position[i]-p.size[i]/2);
   hi[i]=Math.max(hi[i],p.position[i]+p.size[i]/2);
 }
 return parts.length?{w:hi[0]-lo[0],h:hi[2]-lo[2],d:hi[1]-lo[1]}:{w:0,h:0,d:0};
}
function meshes(THREE,parts,finish) {
 const group=new THREE.Group(); group.userData.m7Parts=parts;
 const colour=FINISH_COLOURS[finish];
 if(!colour) throw new RangeError(`Unknown finish: ${finish}`);
 const materials={finish:new THREE.MeshStandardMaterial({color:colour,roughness:.45,metalness:finish.startsWith('Y')||finish.startsWith('D')?.65:.15}),
 dark:new THREE.MeshStandardMaterial({color:'#141414',roughness:.65}),
 // Lens and diffuser faces sit flush with the body; polygon offset draws them on top.
 lens:new THREE.MeshStandardMaterial({color:'#d7d4bd',roughness:.18,metalness:.3,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),
 diffuser:new THREE.MeshStandardMaterial({color:'#faf8eb',roughness:.6,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})};
 for(const p of parts) {
   let g;
   if(p.shape==='box') g=new THREE.BoxGeometry(1,1,1);
   else if(p.shape==='sphere') g=new THREE.SphereGeometry(.5,32,24);
   else {g=new THREE.CylinderGeometry(.5*p.top,.5,1,48);if(p.axis!=='y')g.rotateX(Math.PI/2);}
   const mesh=new THREE.Mesh(g,materials[p.material]);
   mesh.scale.set(...p.size.map(n=>n/1000));mesh.position.set(...p.position.map(n=>n/1000));
   group.add(mesh);
 }
 return group;
}
export const trackMesh=(THREE,track)=>meshes(THREE,trackParts(track),track.finish??'F04');
export const lightMesh=(THREE,family,variant,finish=variant.finishes[0].code,dropMm)=>meshes(THREE,lightParts(family,variant,dropMm),finish);
