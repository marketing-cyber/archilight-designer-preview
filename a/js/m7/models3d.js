// Local axes: X along track, Y across it, -Z down. Dimensions and positions in mm.
// Fixture origin is the underside of the track. Adapter envelope is included in size.w;
// its visible 2 mm mounting plate sits below the origin, not inside the track channel.
import { TRACKS } from './catalog.js';
export const FINISH_COLOURS = { F04:'#f2f2ef', F09:'#1b1b1b', F05:'#1b1b1b',
 Q01:'#f2f2ef', Q03:'#1b1b1b', S01:'#f2f2ef', S02:'#1b1b1b', Y01:'#1b1b1b',
 Y18:'#b8935b', Y16:'#cdb697', Y08:'#d6d9dc', Y07:'#4a4b4d', Y10:'#b9bbbd',
 Y14:'#89704c', Y12:'#b57958', Y15:'#a9abad', Y13:'#515253', Y09:'#c8a456', D05:'#bd8d80', D02:'#c5c9cc' };
const part = (shape,w,h,d,x,y,z,material='finish',extra={}) =>
 ({shape,size:[w,d,h],position:[x,y,z],material,...extra});
const box = (w,h,d,x=0,y=0,z=-h/2,mat='finish') => part('box',w,h,d,x,y,z,mat);
const cyl = (w,h,d,x,y,z,mat='finish',top=1) => part('cylinder',w,h,d,x,y,z,mat,{top});
export function trackParts(track) {
 const spec=TRACKS.find(t=>t.type===track.type);
 if (!spec) throw new RangeError('Unknown track type');
 const {w,h}=spec.profile, len=track.lengthMm, wall=1.2;
 // The lower 18 mm houses the driver. M7H has a second hollow section
 // above that channel. Leave a 7 mm aperture between the retaining lips.
 const recessed=spec.mounting==='recessed';
 const parts=[box(len,wall,13)];
 for(const sign of [-1,1]) {
   parts.push(box(len,h-2*wall,wall,0,sign*(6.5-wall/2),-h/2));
   const lip=w/2-3.5;
   parts.push(box(len,wall,lip,0,sign*(3.5+lip/2),-h+wall/2));
   parts.push(box(len,1.4,1.2,0,sign*4.7,-h+5.5,'dark'));
 }
 if(h>30) parts.push(box(len,wall,10.6,0,0,-h+19));
 // Recessed installations have a continuous ceiling behind them in the
 // planner. A dark inset inside the lips represents the uncut slot.
 if(recessed) parts.push(box(len,0.4,7,0,0,-h+0.47,'dark'));
 return parts;
}

// Sweep the same profile along straight and bent centre lines. Adjacent
// spans share their mitre, including the wide flange on a recessed curve.
// Two buffers per rail regardless of the number of samples in the bend.
export function railMesh(THREE,track,points,Z) {
 const parts=trackParts(track), group=new THREE.Group();
 group.userData.m7Parts=parts;
 const side=points.slice(1).map((p,i)=>Z.clone().cross(p.clone().sub(points[i])).normalize());
 const frames=points.map((p,i)=>{
   const prev=side[i-1]??side[i], next=side[i]??prev;
   return prev.clone().add(next).divideScalar(1+prev.dot(next));
 });
 const material=finishMaterial(THREE,track.finish??'F04');
 for(const key of ['finish','dark']) {
   const pos=[],idx=[];
   for(const part of parts.filter(p=>p.material===key)) {
     const [,y,z]=part.position, [,w,h]=part.size;
     const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
     for(let edge=0;edge<4;edge++) {
       for(let i=0;i<points.length;i++) {
         const n=pos.length/3;
         for(const [u,v] of [corners[edge],corners[(edge+1)%4]]) {
           const p=points[i].clone().addScaledVector(frames[i],(y+u*w/2)/1000).addScaledVector(Z,(z+v*h/2)/1000);
           pos.push(p.x,p.y,p.z);
         }
         if(i) idx.push(n-2,n-1,n,n,n-1,n+1);
       }
     }
   }
   const geo=new THREE.BufferGeometry();
   geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
   geo.setIndex(idx);
   geo.computeVertexNormals();
   group.add(new THREE.Mesh(geo,key==='finish'?material:new THREE.MeshStandardMaterial({color:0x121214,roughness:0.75})));
 }
 return group;
}

// Round parts are lathes: a profile of [r, a] points in mm (a along the part's axis: up for 'z',
// towards the back for 'y'), listed so that the surface's outside is on the right of the walk
// (outer walls bottom to top, recess walls top to bottom). Points may carry their own normal
// [r, a, nr, na] so rounded edges shade smoothly; corners without one stay crisp.
const DEG=Math.PI/180;
const arc=(cr,ca,rad,from,to,n=3)=>Array.from({length:n+1},(_,i)=>{
 const t=(from+(to-from)*i/n)*DEG,c=Math.cos(t),s=Math.sin(t);
 return [cr+rad*c,ca+rad*s,c,s];
});
// u, v: the part's position across its axis (x, y for 'z'; x, z for 'y'; y, z for 'x').
function lathe(prof,axis,u,v,mat='finish',seg=32) {
 let R=0,a0=Infinity,a1=-Infinity;
 for(const [r,a] of prof){R=Math.max(R,r);a0=Math.min(a0,a);a1=Math.max(a1,a);}
 const c=(a0+a1)/2,L=a1-a0,D=2*R;
 const profile=prof.map(([r,a,...n])=>[+r.toFixed(3),+(a-c).toFixed(3),...n.map(k=>+k.toFixed(4))]);
 const [size,position]=axis==='y'?[[D,L,D],[u,c,v]]:axis==='x'?[[L,D,D],[c,u,v]]:[[D,D,L],[u,v,c]];
 return {shape:'lathe',size,position,material:mat,profile,axis,seg};
}
// Outer shell of a round body from a (bottom or front) to b (top or back), open below to radius
// hole, with rounded edges fb (bottom) and ft (top).
const shell=(R,a,b,hole=0,fb=.6,ft=1.5)=>[[hole,a],
 ...(fb>0?arc(R-fb,a+fb,fb,-90,0):[[R,a]]),...(ft>0?arc(R-ft,b-ft,ft,0,90):[[R,b]]),[0,b]];
// Rounded box (plan radius r, edge bevel b) or flat plate with holes [u, v, ru, rv], extruded along axis.
const rbox=(w,h,d,x,y,z,mat='finish',extra={})=>part('rbox',w,h,d,x,y,z,mat,extra);
// Round heads: disc or ball diameter read off the catalogue drawings (pages 96, 100, 106, 112).
const ROUND_HEAD = { to50:50, mars:50, to60:62, to80:80, 'to80-wallwasher':80 };
// Reflector colour inside the cup, as the product photos show it.
const CUP = { pan:'gold', 'pivot-160':'gold', it22:'silver', it28:'champ', it35:'champ', it30:'dark',
 pot:'champ', roller:'dark', mino:'dark', cone:'dark' };
function neckHeight(id,h) {
 const fraction={pan:.2,'pivot-160':.185,pot:.13,'pablo-s':.12};
 if(id==='basilisk') return 2;
 return fraction[id] ? h*fraction[id] : Math.round(h*.17);
}
// Pendants: dropMm (optional) is the chosen cable length; without it the catalogue max is drawn.
export function lightParts(family,v,dropMm) {
 const {w,d}=v.size, id=family.id;
 const h=family.type==='pendant'&&Number.isFinite(dropMm)?v.size.h-v.dropMm+dropMm:v.size.h;
 const p=[rbox(w,2,Math.min(7,d),0,0,-1,'mount',{r:1,b:.25})];
 const body=v.bodySize;
 const L=(prof,mat,seg,axis='z',u=0,vv=0)=>p.push(lathe(prof,axis,u,vv,mat,seg));
 // Lens at depth in a cup open to radius ro at a (facing down for 'z', front for 'y').
 const cup=(ro,rl,a,depth,mat,axis='z',u=0,vv=0,seg=32,lensMat='lens')=>{
   const aL=a+depth;
   const lip=Math.min(.6,depth*.2);
   // A turned bezel, angled reflector and convex optic. Only the optical
   // face emits, leaving a readable rim even with the lights on.
   L([[rl,aL],[rl*1.08,aL],[ro-.35,a+lip],[ro-.35,a],[ro,a]],mat,seg,axis,u,vv);
   const sag=Math.min(rl*.22,depth*.65);
   L([[0,aL-sag],[rl*.48,aL-sag*.83],[rl*.8,aL-sag*.47],[rl,aL]],lensMat,seg,axis,u,vv);
 };
 // A hanging can: round body from top to bottom (z), cup in its open end.
 const can=(D,top,bot,{ft=D*.07,fb=.5,lip=.8,depth=D*.45,lens=.42,mat=CUP[id]??'dark',x=0,y=0}={})=>{
   const R=D/2;
   L(shell(R,bot,top,R-lip,fb,ft),'finish',32,'z',x,y);
   cup(R-lip,R*lens,bot,depth,mat,'z',x,y);
 };
 // Grid of round lens cells sunk into a flat underside (plate with holes, cup walls, lenses).
 const cells=(bw,bd,bot,depth,pts,rh,mat,{r=1,rl=rh*.62}={})=>{
   p.push(rbox(bw,depth,bd,0,0,bot+depth/2,'finish',{r,holes:pts.map(([x,y])=>[x,y,rh,rh])}));
   const seg=pts.length>6?12:16;
   for(const [x,y] of pts) {
     const a=bot+depth-.12;
     p.push(lathe([[rl,a],[rh*.83,bot+depth*.52],[rh-.35,bot+.28],[rh-.35,bot],[rh,bot]],'z',x,y,mat,seg));
     p.push(lathe([[0,a-depth*.26],[rl*.75,a-depth*.16],[rl,a]],'z',x,y,'lens',seg));
   }
 };
 const row=(n,pitch,y=0)=>Array.from({length:n},(_,i)=>[(i-(n-1)/2)*pitch,y]);
 const grid=(n,pitch)=>row(n,pitch).flatMap(([x])=>row(n,pitch).map(([y])=>[x,y]));
 if (family.type==='pendant') {
   const bh=body?.h??(id==='luna-pendant'?d:179), drop=h-bh;
   p.push(cyl(5.6,6,5.6,0,0,-5,'mount'));
   if(id!=='luna-pendant') p.push(cyl(2.1,drop-8,2.1,0,0,-(drop+8)/2,'dark'));
   if(id==='luna-pendant') {
     // Black cap over an opal glass ball (the cap ends the cable 5 mm early).
     p.push(cyl(2.1,drop-13,2.1,0,0,-(drop+3)/2,'dark'));
     L(shell(8,-drop-2,-drop+5,0,.4,1),'finish',24);
     L(arc(0,-h+d/2,d/2,-90,90,24),'opal',40);
   } else if(id==='marmar') {
     // Aluminium cap (rounded shoulder, cable gland) over an alabaster capsule.
     const R=(body?.w??d)/2, top=-drop, cap=bh*.38, gl=8;
     L(shell(5,top-gl,top,0,0,1),'finish',16);
     L([[R-.4,top-cap],...arc(R-21,top-gl-21,21,0,90,8),[0,top-gl]],'finish',32);
     L([[0,-h],...arc(R-19,-h+19,19,-90,0,8),[R-.4,top-cap]],'stone',32);
   } else {
     // Mino: slim tube, dark cup and lens at the bottom.
     const D=body?.w??d;
     L(shell(3,-drop,-drop+5,0,.3,.5),'dark',16);
     can(D,-drop,-h,{ft:1,depth:D*.48,lens:.53,mat:'dark'});
     L([[D*.49,-h+D*1.55],[D*.501,-h+D*1.55],[D*.501,-h+D*1.55+.48],[D*.49,-h+D*1.55+.48]],'dark');
   }
 } else if (id==='slash'||id==='slit') {
   // Slim bar; Slash shows a row of 12 small lenses, Slit one long opal slot.
   const rec=1.5;
   p.push(rbox(w,h-2-rec,d,0,0,-2-(h-2-rec)/2,'finish',{r:.8}));
   if(id==='slash') cells(w,d,-h,rec,row(12,w/12),d*.3,'dark',{r:.8,rl:d*.22});
   else {
     p.push(rbox(w,rec,d,0,0,-h+rec/2,'finish',{r:.8,holes:[[0,0,w/2-4,d*.24,1]]}));
     p.push(box(w-9,.2,d*.48,0,0,-h+rec,'diffuser'));
   }
 } else if (id==='luna') {
   // Black neck and cap over an opal ball.
   L(shell(6,-h+d-2,-2,0,0,.5),'finish',24);
   L(shell(13,-h+d-3,-h+d+.8,0,.6,.5),'finish',32);
   L(arc(0,-h+d/2,d/2,-90,90,24),'opal',40);
 } else if (id==='to50') {
   // Disc head held at its side by a flat arm (drawing page 96: 59 mm overall, disc 50 x 20).
   const R=25, zc=-h+R, xc=4+R;
   p.push(rbox(8,-zc+2,7,0,3.5,(zc-2)/2,'finish',{r:3.4}));
   L([[0,0],[4,0],[4,8],[0,8]],'finish',16,'x',2,zc);
   L([[15,-8.6],[17,-8.6],[17,-10],...arc(R-1.5,-8.5,1.5,-90,0),...arc(R-7,3,7,0,90,6),[0,10]],'finish',40,'y',xc,zc);
   cup(15,12,-8.6,1.6,'dark','y',xc,zc,40);
 } else if (id==='mars') {
   // Ball cut flat at the front (lens 30 mm), on a side stem (drawing page 100: 58 x 45).
   const R=25, zc=-h+R, xc=4+R, yc=-d/2+20, fa=-d/2, t=Math.asin(-20/R)/DEG;
   p.push(rbox(8,-zc+2,8,0,0,(zc-2)/2,'finish',{r:3.9}));
   L([[0,0],[4,0],[4,8],[0,8]],'finish',16,'x',0,zc);
   L([[12.5,fa],[15,fa],...arc(0,yc,R,t,90,10)],'finish',40,'y',xc,zc);
   cup(12.5,9,fa,6,'dark','y',xc,zc,32);
 } else if (id==='to80'||id==='to80-wallwasher') {
   // Flat drum facing the room on a short neck (page 106: 80 x 25, opening 45).
   const R=40, zc=-h+R, t=d/2;
   L(shell(4,-h+2*R,-2,0,0,0),'finish',16,'z',0,t-6);
   L(shell(R,-t,t,22.5,2,3),'finish',48,'y',0,zc);
   // Concentric prismatic reflector around the small central optic.
   const rings=[[12,-t+2]];
   for(let i=0;i<6;i++) rings.push([12+i*1.75,-t+.75],[12.85+i*1.75,-t+1.52],[13.75+i*1.75,-t+.75]);
   rings.push([22.5,-t]);
   L(rings,'silver',48,'y',0,zc);
   cup(12,10,-t+2,2,'silver','y',0,zc,40,id==='to80'?'lens':'diffuser');
 } else if (id==='to60') {
   // Dished drum with a short lens nozzle in the middle (page 112: 62 x 31, nozzle 30).
   const R=31, zc=-h+R, t=d/2, back=t;
   L(shell(4,-h+2*R,-2,0,0,0),'finish',16,'z',0,back-8);
   // Rim 4 mm behind the nozzle front, dish sinking to the nozzle foot.
   const rim=-t+4;
   L([[11,-t],[15,-t],[15,rim+9],[R-4,rim],...arc(R-4,rim+4,4,-90,0),...arc(R-3,back-3,3,0,90),[0,back]],'finish',48,'y',0,zc);
   cup(11,8,-t,3,'dark','y',0,zc,32);
 } else if (id==='pablo-s') {
   // Zoom spot: connector, barrel, collar with two locking knobs, ribbed zoom rings, lens.
   const R=d/2, z=k=>-h*k, joint=-neckHeight(id,h);
   L(shell(R*.32,joint,-2,0,0,.5),'finish',16);
   p.at(-1).fixed=true;
   L(shell(R,z(.45),joint,0,.5,R*.25),'finish',32);
   L(shell(R*.96,z(.55),z(.45),0,0,0),'finish',32);
   for(const s of [-1,1]) {
     L([[0,0],[R*.3,0],[R*.3,R*.5],[0,R*.5]],'dark',12,'x',0,z(.5));
     p.at(-1).position[0]=s*(R*.96+R*.25);
   }
   L(shell(R*.84,-h,z(.55),R*.6,.6,0),'finish',32);
   cup(R*.6,R*.5,-h,R*.3,'dark');
   for(const k of [.62,.76,.93]) p.push(part('ribbed',d*.92,h*.07,d*.92,0,0,z(k),'finish',{ribs:18}));
 } else if (id==='basilisk' && h>=40) {
   // A rotating upper housing and a folding four-cell lower blade. The
   // hinge runs across the width. Its two knuckles alternate at mid-span.
   const bw=64, bd=13, rec=3, joint=h*.46, r=bd/2;
   p.push(rbox(bw,joint-r-2,bd,0,0,-(joint-r+2)/2,'finish',{r:5.8,fixed:true}));
   for(const side of [-1,1]) {
     L([[0,-13],[r,-13],[r,13],[0,13]],'finish',24,'x',0,-joint);
     p.at(-1).position[0]=side*13.12;
     p.at(-1).fixed=side===-1;
   }
   p.push(rbox(bw,h-joint-r-rec,bd,0,0,-(h+joint+r-rec)/2,'finish',{r:5.8}));
   cells(bw,bd,-h,rec,row(4,14),4.6,'dark',{r:5.8,rl:3.4});
 } else if (id==='basilisk') {
   // Basilisk linear bar (page 130): 12 small lenses along the underside.
   const rec=2;
   p.push(rbox(w,h-2-rec,d,0,0,-2-(h-2-rec)/2,'finish',{r:1.2}));
   cells(w,d,-h,rec,row(12,w/12.5),3.4,'dark',{r:1.2,rl:2.4});
 } else if (id==='nod') {
   // Low drum with an opal diffuser set up inside a thin rim (page 178).
   const R=d/2, rec=6;
   L([[R-2.5,-h+rec],[R-2.5,-h],...arc(R-1,-h+1,1,-90,0),...arc(R-3,-5,3,0,90),[0,-2]],'finish',64);
   L([[0,-h+rec],[R-2.5,-h+rec]],'diffuser',64);
 } else if (id==='cubilux') {
   // Cube with a 2 x 2 or 3 x 3 grid of sunk lens cups (page 142).
   const n=d>55?3:2, pitch=(d-6)/n, rec=4;
   p.push(rbox(d,h-2-rec,d,0,0,-2-(h-2-rec)/2,'finish',{r:1.2}));
   cells(d,d,-h,rec,grid(n,pitch),pitch*.38,n===2?'champ':'dark',{r:1.2});
 } else if(id==='lotus') {
   // Box with a row (linear) or grid (square) of faceted reflector cups underneath.
   const bw=body?.w??w, rec=Math.min(5,h*.2), sq=bw<80&&d>30;
   p.push(rbox(bw,h-2-rec,d,0,0,-2-(h-2-rec)/2,'finish',{r:.8}));
   if(sq) { const n=d<50?2:3, pitch=(d-4)/n; cells(bw,d,-h,rec,grid(n,pitch),pitch*.445,h>25?'gold':'silver',{r:.8}); }
   else { const n=Math.max(3,Math.round(bw/18.4)), pitch=(bw-4)/n; cells(bw,d,-h,rec,row(n,pitch),Math.min(pitch*.46,d*.4),h>25?'champ':'silver',{r:.8}); }
 } else if(id==='cone') {
   // Thin-walled cone on a small neck (page 170), dark inside with the lens near the apex.
   const R=d/2, top=-5;
   L(shell(5,top,-2,0,0,0),'finish',24);
   L([[R-1,-h],[R,-h],[5.5,top],[0,top]],'finish',64);
   cup(R-1,7,-h,h-22,'smoke','z',0,0,64);
 } else if(id==='roller') {
   // Plain can with its top in the track adapter, a wide dark ring round the lens; tabs either side.
   const R=d/2;
   can(d,-2,-h,{ft:1,lip:1.15,depth:d*.32,lens:.55,mat:'smoke'});
   L([[R*.55,-h+d*.32],[R*.55,-h+d*.24],[R*.624,-h+d*.24]],'silver',32);
   for(const s of [-1,1]) p.push(box(2.4,6,5,s*(R+1.2),0,-5));
 } else {
   // Cylinder spots hanging on a stem: Pan, Pivot 160, IT22 / 28 / 35 / 30, Pot.
   const D=d, R=D/2;
   if(id==='pot') {
     // Mounting block sunk into the side of the tube (page 92).
     const bt=-neckHeight(id,h);
     can(D,bt,-h,{ft:2,depth:D*.4,lens:.48});
     p.push(rbox(D*.26,h*.26,D*.19,0,R-D*.1,-2-h*.13,'mount',{r:1}));
     p.push(rbox(D*.2,-bt-2,D*.78,0,0,bt/2-1,'mount',{r:1}));
     p.push(box(D*.36,h*.29,1,0,R-.5,-2-h*.145,'dark'));
   } else if(id==='pivot-160') {
     // Thin rod into a knuckle, long tube with a slot down its back (page 57).
     const s=neckHeight(id,h);
     L(shell(Math.max(2,D*.07),-s,-2,0,0,0),'mount',16);
     L([[0,-D*.25],[D*.17,-D*.25],[D*.17,D*.25],[0,D*.25]],'dark',16,'x',0,-s);
     can(D,-s,-h,{ft:D*.1,depth:D*.6,lens:.38});
     p.push(rbox(D*.21,(h-s)*.55,1.35,0,R-.58,-s-(h-s)*.275,'dark',{r:.62}));
   } else if(id==='pan') {
     // Short rod into a slot at the top of the tube (page 49).
     const s=neckHeight(id,h);
     L(shell(Math.max(2.5,D*.1),-s-1,-2,0,0,0),'mount',16);
     can(D,-s,-h,{ft:D*.08,depth:D*.5,lens:.4});
     p.push(rbox(D*.22,(h-s)*.33,1.3,0,R-.54,-s-(h-s)*.165,'dark',{r:.6}));
   } else {
     // IT: a short ribbed knuckle on top of the tube (pages 68-86); IT30 has a knurled zoom ring.
     const s=neckHeight(id,h), rs=Math.max(3.5,R*.38);
     L(shell(rs,-s,-2,0,0,.6),'finish',20);
     p.at(-1).fixed=true;
     p.push(part('ribbed',rs*2.1,s*.3,rs*2.1,0,0,-2-(s-2)*.45,'finish',{ribs:10,fixed:true}));
     if(id==='it30') {
       const rl=h*.108;
       can(D*.93,-s,-h,{ft:D*.07,depth:D*.29,lens:.58,lip:1.9});
       p.push(part('ribbed',D,rl,D,0,0,-h+1+rl/2,'finish',{ribs:40}));
     } else can(D,-s,-h,{ft:D*.07,depth:D*.45,lens:.42});
   }
 }
 return p;
}
// Descriptors have no rotations: a cylinder, lathe, rounded box or ribbed ring has its axis along
// Z unless axis is 'y' (or 'x'); box, sphere and cylinder scale to size, lathe, rbox and ribbed
// are built in millimetres from their own fields.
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
// Axis-aligned turns: a geometry built along Y (lathe) or extruded along Z (rbox) onto its axis.
const turn=(THREE,g,from,axis)=>{
 if(axis===from) return g;
 const m=new THREE.Matrix4();
 if(from==='y') axis==='z'?m.makeRotationX(Math.PI/2):m.makeRotationZ(-Math.PI/2);
 else axis==='x'?m.set(0,0,1,0, 1,0,0,0, 0,1,0,0, 0,0,0,1):m.set(0,1,0,0, 0,0,1,0, 1,0,0,0, 0,0,0,1);
 return g.applyMatrix4(m);
};
function latheGeometry(THREE,prof,seg) {
 const pos=[],nor=[],idx=[],uv=[];
 for(let s=0;s<prof.length-1;s++) {
   const P=prof[s],Q=prof[s+1],dr=Q[0]-P[0],da=Q[1]-P[1],l=Math.hypot(dr,da);
   if(!l) continue;
   const sn=[da/l,-dr/l];
   // A point's own normal only where the surface runs smoothly through it.
   const nOf=pt=>pt.length>2&&pt[2]*sn[0]+pt[3]*sn[1]>.95?[pt[2],pt[3]]:sn;
   const ends=[[P,nOf(P)],[Q,nOf(Q)]], base=pos.length/3;
   for(let i=0;i<=seg;i++) {
     const f=i/seg*2*Math.PI,si=Math.sin(f),co=Math.cos(f);
     for(const [pt,n] of ends) {
       uv.push(i/seg,(pt[1]-prof[0][1])/(prof.at(-1)[1]-prof[0][1]||1));
       pos.push(pt[0]*si,pt[1],pt[0]*co); nor.push(n[0]*si,n[1],n[0]*co); }
   }
   for(let i=0;i<seg;i++) { const a=base+i*2,b=a+2,c=b+1,d=a+1; idx.push(a,b,d,c,d,b); }
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
 g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
 g.setIndex(idx);
 return g;
}
function rboxGeometry(THREE,p) {
 const [w,d,h]=p.size, ax=p.axis??'z';
 const [U,V,E]=ax==='z'?[w,d,h]:ax==='x'?[d,h,w]:[h,w,d];
 const r=Math.max(0,Math.min(p.r??0,U/2-.01,V/2-.01)), holes=p.holes??[];
 const b=holes.length?0:Math.min(p.b??r*.5,E/2*.9,r);
 const s=new THREE.Shape(), x=U/2, y=V/2;
 if(r>0) {
   s.moveTo(-x+r,-y); s.lineTo(x-r,-y); s.absarc(x-r,-y+r,r,-Math.PI/2,0);
   s.lineTo(x,y-r); s.absarc(x-r,y-r,r,0,Math.PI/2); s.lineTo(-x+r,y);
   s.absarc(-x+r,y-r,r,Math.PI/2,Math.PI); s.lineTo(-x,-y+r); s.absarc(-x+r,-y+r,r,Math.PI,1.5*Math.PI);
 } else { s.moveTo(-x,-y); s.lineTo(x,-y); s.lineTo(x,y); s.lineTo(-x,y); }
 for(const [hx,hy,ru,rv,slot] of holes) {
   const path=new THREE.Path();
   if(slot) { // Stadium: straight sides, round ends.
     path.moveTo(hx-ru+rv,hy-rv); path.lineTo(hx+ru-rv,hy-rv); path.absarc(hx+ru-rv,hy,rv,-Math.PI/2,Math.PI/2);
     path.lineTo(hx-ru+rv,hy+rv); path.absarc(hx-ru+rv,hy,rv,Math.PI/2,1.5*Math.PI);
   } else path.absellipse(hx,hy,ru,rv,0,2*Math.PI,true);
   s.holes.push(path);
 }
 const g=new THREE.ExtrudeGeometry(s,{depth:E-2*b,bevelEnabled:b>0,bevelThickness:b,bevelSize:b,
   bevelOffset:-b,bevelSegments:2,curveSegments:holes.length>6?6:holes.length?12:r>3?6:3});
 g.translate(0,0,-(E-2*b)/2);
 return turn(THREE,g,'z',ax);
}
function ribbedGeometry(THREE,p) {
 const [D,,H]=p.size, n=p.ribs??16;
 let g=new THREE.CylinderGeometry(D/2,D/2,H,n*2,1,true);
 const a=g.attributes.position;
 for(let i=0;i<a.count;i++) if(i%(n*2+1)%2) { a.setX(i,a.getX(i)*.96); a.setZ(i,a.getZ(i)*.96); }
 g=g.toNonIndexed(); g.computeVertexNormals();
 return turn(THREE,g,'y',p.axis??'z');
}
// Millimetre geometry for the built shapes is shared between lights (disposeGroup keeps it).
const BUILT=new Map();
function builtGeometry(THREE,p) {
 const key=JSON.stringify([p.shape,p.size,p.profile,p.seg,p.r,p.b,p.holes,p.ribs,p.axis]);
 let g=BUILT.get(key);
 if(!g) {
   g=p.shape==='lathe'?turn(THREE,latheGeometry(THREE,p.profile,p.seg??32),'y',p.axis??'z')
     :p.shape==='rbox'?rboxGeometry(THREE,p):ribbedGeometry(THREE,p);
   g.userData.shared=true; BUILT.set(key,g);
 }
 return g;
}
function finishMaterial(THREE,finish) {
 // Compensate for the reflected room on brushed metals. Card swatches stay unchanged.
 const brushedColor={Y14:'#b29868',Y12:'#d48b70',Y15:'#bdc0c3',Y13:'#57585c'};
 const color=brushedColor[finish]??FINISH_COLOURS[finish];
 if(!color) throw new RangeError(`Unknown finish: ${finish}`);
 const chrome=finish==='Y08'||finish==='D02';
 const brushed=finish!=='Y01'&&/^[YD]/.test(finish);
 return new THREE.MeshStandardMaterial({color,roughness:chrome ? .16 : brushed ? .32 : .46,metalness:chrome ? .92 : brushed ? .67 : .16});
}

// A small seamless transmission map keeps the alabaster mottled and the
// opal globe darker at the cap. No external texture or additional loader.
const transmissionMaps=new Map();
function transmissionMap(THREE,stone) {
 if(transmissionMaps.has(stone)) return transmissionMaps.get(stone);
 const n=128, data=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
   const a=2*Math.PI*x/n, v=y/(n-1);
   const grain=Math.sin(4*a+28*v+Math.sin(7*a-48*v))+Math.sin(9*a+57*v+2*Math.cos(2*a+24*v));
   const k=stone ? .78+.08*grain+.05*Math.cos(3*a-19*v) : .52+.48*Math.sin(Math.PI*(.19+.81*v));
   const i=(y*n+x)*4;
   data[i]=data[i+1]=data[i+2]=Math.round(255*k);
   data[i+3]=255;
 }
 const map=new THREE.DataTexture(data,n,n);
 map.magFilter=map.minFilter=THREE.LinearFilter;
 map.wrapS=THREE.RepeatWrapping;
 map.needsUpdate=true;
 transmissionMaps.set(stone,map);
 return map;
}

function meshes(THREE,parts,finish) {
 const group=new THREE.Group(); group.userData.m7Parts=parts;
 const metal=(color,roughness=.3)=>new THREE.MeshStandardMaterial({color,roughness,metalness:.6});
 const materials={finish:finishMaterial(THREE,finish),
 mount:finishMaterial(THREE,/^(Y|D)/.test(finish)?'Q03':finish),
 smoke:metal('#635748',.48),
 opal:new THREE.MeshStandardMaterial({color:'#f3f2ec',roughness:.24,polygonOffset:true,polygonOffsetUnits:-1}),
 dark:new THREE.MeshStandardMaterial({color:'#141414',roughness:.65}),
 // Reflector cups seen in the product photos.
 gold:metal('#c39a5a'),champ:metal('#a89878',.35),silver:metal('#c4c4c0',.25),
 // Polygon offset also identifies the optical faces to the renderer.
 lens:new THREE.MeshStandardMaterial({color:'#d7d4bd',roughness:.3,metalness:.1,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),
 diffuser:new THREE.MeshStandardMaterial({color:'#faf8eb',roughness:.6,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),
 // Marmar's alabaster: glows like a diffuser when lit (view3d dims its own colour then).
 stone:new THREE.MeshStandardMaterial({color:'#e6d2a2',roughness:.55,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})};
 materials.opal.userData={opal:true};
 materials.stone.userData={stone:true,base:'#e6d2a2'};
 const repeated=new Map();
 for(const p of parts) {
   let g, built=p.shape==='lathe'||p.shape==='rbox'||p.shape==='ribbed';
   if(built) g=builtGeometry(THREE,p);
   else if(p.shape==='box') g=new THREE.BoxGeometry(1,1,1);
   else if(p.shape==='sphere') g=new THREE.SphereGeometry(.5,32,24);
   else {g=new THREE.CylinderGeometry(.5*p.top,.5,1,48);if(p.axis!=='y')g.rotateX(Math.PI/2);}
   const mat=materials[p.material];
   if(mat.userData.stone||mat.userData.opal) {
     mat.emissiveMap=transmissionMap(THREE,!!mat.userData.stone);
     if(mat.userData.stone) mat.map=mat.emissiveMap;
   }
   const mesh=new THREE.Mesh(g,mat);
   mesh.userData.axis=p.axis;
   mesh.userData.heightMm=p.size[2];
   mesh.userData.fixed=p.material==='mount'||p.fixed;
   if(built) mesh.scale.setScalar(1/1000); else mesh.scale.set(...p.size.map(n=>n/1000));
   mesh.position.set(...p.position.map(n=>n/1000));
   // Repeated cups and lenses in a grille share both geometry and draw call.
   if(built && p.shape==='lathe' && p.seg<=16 && p.axis==='z' && !mesh.userData.fixed) {
     const key=g.uuid+p.material;
     if(!repeated.has(key)) repeated.set(key,[]);
     repeated.get(key).push(mesh);
   } else group.add(mesh);
 }
 for(const list of repeated.values()) {
   if(list.length===1) { group.add(list[0]); continue; }
   const batch=new THREE.InstancedMesh(list[0].geometry,list[0].material,list.length);
   list.forEach((m,i)=>{m.updateMatrix();batch.setMatrixAt(i,m.matrix);});
   group.add(batch);
 }
 return group;
}
export function trackMesh(THREE,track,ends={}) {
 const half=track.lengthMm/2000;
 const {profile:{w,h},mounting}=TRACKS.find(s=>s.type===track.type);
 const foldDepth=mounting==='recessed' ? .001 : h/1000;
 const allowance={corner:w/2000,open:.0015,fold:foldDepth};
 const trim=end=>allowance[ends[end]]??0;
 const start=-half+trim('start'), end=half-trim('end');
 const g=railMesh(THREE,track,[new THREE.Vector3(start,0,0),new THREE.Vector3(end,0,0)],new THREE.Vector3(0,0,1));
 const fitting=(width,depth,height,x,z,mat)=>{
   const m=new THREE.Mesh(new THREE.BoxGeometry(width,depth,height),g.children[mat].material);
   m.position.set(x,0,z);
   g.add(m);
 };
 for(const [key,x,sign] of [['start',start,-1],['end',end,1]]) {
   if(ends[key]==='open') fitting(.0015,w/1000,h/1000,x+sign*.00075,-h/2000,0);
   if(ends[key]==='fold') fitting(.04,.0068,.001,x-sign*.02,-h/1000+.0002,1);
   if(ends[key]==='corner'||ends[key]==='curve') fitting(.0175,.0068,.001,x-sign*.00875,-h/1000+.0002,1);
 }
 for(let x=-half+2;x<half-.018;x+=2) fitting(.035,.0068,.001,x,-h/1000+.0002,1);
 return g;
}
export const lightMesh=(THREE,family,variant,finish=variant.finishes[0].code,dropMm)=>meshes(THREE,lightParts(family,variant,dropMm),finish);

// Pose the optical assembly once, in track space. The adapter stays flush even
// when the fitting is aimed across a rail. Return the centre of the aperture.
export function poseHead(THREE,g,{family,variant},aim,heightMm) {
 const {id}=family, {d,h}=variant.size;
 const down=new THREE.Vector3(0,0,-1);
 const aperture=down.clone().multiplyScalar(heightMm/1000);
 if(!family.adjustable) return aperture;
 const pivot=new THREE.Vector3();
 const turn=new THREE.Quaternion();
 let moving;
 if(ROUND_HEAD[id]) {
   // The drawing shows these heads side-on. Tilt about the transverse pin.
   const side=id==='to50'||id==='mars';
   pivot.set(side ? .029 : 0,0,(ROUND_HEAD[id]/2-h)/1000);
   turn.setFromUnitVectors(new THREE.Vector3(0,-1,0),aim);
   moving=g.children.filter(m=>m.userData.axis==='y');
   aperture.copy(pivot).addScaledVector(aim,d/2000);
   if(!side) {
     // Replace the stub above the rim with a stem to the back of the disc.
     const stem=g.children.find(m=>m.userData.axis==='z');
     const length=-pivot.z-.002;
     stem.scale.z=length/stem.userData.heightMm;
     stem.position.set(0,0,-.002-length/2);
   }
 } else if(id==='basilisk' && h>=40) {
   pivot.z=-h*.46/1000;
   const yaw=Math.hypot(aim.x,aim.y)>1e-6 ? Math.atan2(-aim.x,aim.y) : 0;
   const swivel=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),yaw);
   turn.setFromAxisAngle(new THREE.Vector3(1,0,0),Math.acos(THREE.MathUtils.clamp(-aim.z,-1,1))).premultiply(swivel);
   for(const m of g.children.slice(1)) if(m.userData.fixed) {
     m.position.applyQuaternion(swivel);
     m.quaternion.copy(swivel);
   }
   moving=g.children.filter(m=>!m.userData.fixed);
   aperture.copy(pivot).addScaledVector(aim,h*.54/1000);
 } else {
   if(aim.z<-.99999) return aperture;
   const blade=id==='basilisk';
   const neck=neckHeight(id,h);
   pivot.z=-neck/1000;
   moving=g.children.filter((m,i)=>i && !m.userData.fixed);
   turn.setFromUnitVectors(down,aim);
   // Clearance for the upper edge of the barrel at large tilts.
   const radius=blade ? variant.size.w/2 : id==='pablo-s' ? d*.74 : d/2;
   const clearance=blade?Math.abs(aim.x)*radius+Math.abs(aim.y)*d/2:radius*Math.hypot(aim.x,aim.y);
   const extension=Math.max(0,clearance+2-neck)/1000;
   if(extension>0) {
     const pin=new THREE.Mesh(new THREE.CylinderGeometry(.003,.003,extension+.001,12),g.children[0].material);
     pin.rotation.x=Math.PI/2;
     pin.position.z=pivot.z-extension/2;
     g.add(pin);
     for(const m of moving) m.position.z-=extension;
     pivot.z-=extension;
   }
   aperture.copy(pivot).addScaledVector(aim,(heightMm-neck)/1000);
 }
 for(const mesh of moving) {
   mesh.position.sub(pivot).applyQuaternion(turn).add(pivot);
   mesh.quaternion.premultiply(turn);
 }
 return aperture;
}
