// 2026 M7 Micro 48V catalogue. Millimetres throughout.
import { SOAR_FINISHES } from './soar.js';
import { pimSku } from './pim.js';
// Printed page references and extraction conventions: review/v6/DATA-NOTES.md.
const ALL = ['M7A', 'M7E', 'M7T', 'M7H'];
const AH = ['M7A', 'M7H'];
const finishes = pairs => pairs.map(([code, name]) => ({ code, name }));
const TRACK_FINISHES = finishes([['F04','White'], ['F09','Black']]);
// Special track finishes (printed pages 31-32): M7A and M7H only; Chrome on M7A only.
const SPECIAL = (chrome) => finishes([['Y18','Brushed Gold'], ['Y16','Brushed Champagne'], ...(chrome ? [['Y08','Chrome']] : []),
  ['Y07','Brushed Anthracite'], ['Y10','Brushed Silver']]).map(f => ({ ...f, special: true }));
const TRACK_FINISHES_BY_TYPE = { M7A: [...TRACK_FINISHES, ...SPECIAL(true)], M7H: [...TRACK_FINISHES, ...SPECIAL(false)] };
const METALS = [['Y14','Brushed Bronze'], ['Y12','Brushed Copper'], ['Y15','Brushed Steel'], ['Y13','Brushed Anthracite']];
const MATTE = finishes([['Q01','Matte White'], ['Q03','Matte Black'], ...METALS]);
const WHITE = finishes([['F04','White'], ['F05','Black'], ...METALS]);
const SIMPLE = finishes([['S01','White'], ['S02','Black']]);
const CCT = [2700,3000,3500,4000];
export const TRACKS = [
  ['M7A','surface',13,20], ['M7E','recessed',45,21],
  ['M7T','recessed',44,21], ['M7H','suspended',13,50],
].map(([type,mounting,w,h]) => ({
  type, mounting, profile:{w,h}, finishes:TRACK_FINISHES_BY_TYPE[type] ?? TRACK_FINISHES,
  pieces:[10,14,20,30].map(n => ({model:`M07${type.at(-1)}${n}`, code:pimSku(`M07${type.at(-1)}${n}`), legacyCode:`17.M07${type.at(-1)}${n}000`, lengthMm:n*100}))
    .filter(p => p.code),
})).map(t => ({ ...t, hidden: !t.pieces.length }));
// A track type with no piece in the PIM (M7T, plastered in) is kept for old links but not offered.
// The Soar floor lamp's own track up its pole (soar.js): no pieces to buy, the lamp's two finishes.
TRACKS.push({ type:'M7O', mounting:'stand', profile:{w:13,h:20}, finishes:SOAR_FINISHES, pieces:[] });
const accessory = (model,code,name,role,tracks,confirmed=true,note=null,extra={}) => ({model,code:pimSku(model),legacyCode:code,name,role,tracks,confirmed,note,...extra});
const AET = ['M7A','M7E','M7T'];
export const ACCESSORIES = [
  accessory('M07L01','17.M07L01000','Power feed with 500 mm lead','feed',AET),
  accessory('M07L03','17.M07L03000','Flexible corner connector','connector',AET,true,'80 mm flexible link. Drawn at every corner on the M7A, M7E and M7T spreads.',{use:'corner'}),
  accessory('M07L04','17.M07L03H00','Straight track connector','connector',ALL,true,'35 mm link. Drawn with the M07L05 joint clip at every straight joint, and the only joiner listed for M7H.',{use:'joint'}),
  accessory('M07L05','17.M07L04000','Track joint clip','joint',AET),
  accessory('M07L06','17.M07L05000','Track end cap','endcap',AET),
  ...AET.flatMap(t => [
    accessory(`M07${t.at(-1)}H0`,`17.M07${t.at(-1)}H9000`,'Flat track corner (same surface)','cornerFlat',[t]),
    accessory(`M07${t.at(-1)}V0`,`17.M07${t.at(-1)}V9000`,'Inside track corner (ceiling to wall or wall to wall)','cornerCeilingWall',[t],true,'Drawn at a ceiling-to-wall edge and at a wall-to-wall inside corner.'),
    accessory(`M07${t.at(-1)}E0`,`17.M07${t.at(-1)}E9000`,'Outside track corner','cornerOutside',[t],false,'Outside-corner orientation and allowed surface pairs to be confirmed by Archilight.'),
  ]),
  accessory('M07L16','17.M07L16000','Power box','feed',['M7A'],false,'433 x 28 x 36 mm housing drawn at a track end. Optional; contents and whether it replaces M07L01 to be confirmed by Archilight. Not added to parts lists.',{optional:true}),
  accessory('M07L07','17.M07L05H00','Suspended track end cap','endcap',['M7H']),
  accessory('M07L08','17.M07L06H00','Track suspension set, 2000 mm','suspension',['M7H']),
  accessory('M07L17','17.M07L16H00','Suspended power box with 2000 mm lead','feed',['M7H'],false,'Ceiling box with a 2000 mm lead down to the track, drawn as the M7H power feed (M07L01 is not listed for M7H). Supply contents to be confirmed by Archilight.'),
].filter(a => a.code);
// One row per printed model, never synthesise order codes from option suffixes.
// lmPerW and beamDeg describe the explicitly recorded default, not every option.
function variant(model,code,watts,w,h,d,beams,eff,finish=MATTE,extra={}) {
  return {model,code:pimSku(model),legacyCode:code,lengthMm:w,size:{w,h,d},watts,lumens:null,
    lmPerW:eff[0],lmPerWByCct:Object.fromEntries(CCT.map((c,i) => [c,eff[i]])),
    beamDeg:beams.length ? beams[0] : null,beamOptionsDeg:beams,
    cct:[...CCT],cri:90,criComparison:'>',finishes:finish,dropMm:null,...extra};
}
function family(id,name,type,page,adjustable,variants,compat=ALL) {
  return {id,name,type,page,compat:[...compat],adjustable,variants:variants.filter(v => v.code)};
}
const E128=[128,132,133,137], E134=[134,139,141,142], E136=[136,148,159,160];
const E140=[140,151,161,162], ESM=[134,150,150,169];
// Family names are the Archilight (PIM) series names; ids stay the catalogue ones (photos, links).
export const FAMILIES = [
  family('slash','Cadence','linear',36,false,[variant('SS0006','17.025A12000',6,300,18,7,[24,50],[95,105,114,114],SIMPLE)]),
  family('slit','Fascia','linear',42,false,[
    variant('SL0006','17.026A03000',6,300,18,7,[110],[133,136,139,142],SIMPLE),
    variant('SL0110','17.026A06000',10,600,18,7,[110],[133,136,139,142],SIMPLE),
    variant('SL0215','17.026A09000',15,900,18,7,[110],[133,136,139,142],SIMPLE)]),
  family('pan','Billet','spot',49,true,[
    variant('PA0004','17.027A01000',4,150,54,26,[25,32,38,57],E128),
    variant('PA0106','17.028A01000',6,150,64,31,[18,25,33,46],E128),
    variant('PA0210','17.029A01000',10,150,75,45,[19,26,35,44],E134,MATTE,{page:50})]),
  family('pivot-160','Radian','spot',57,true,[
    variant('PV0004','17.030A01000',4,150,100,23,[24,32,38,50],E128),
    variant('PV0106','17.031A01000',6,150,120,31,[18,23,33,43],E128),
    variant('PV0215','17.032A01000',15,150,145,45,[18,25,30,40],E134,MATTE,{page:58})]),
  family('it22','Stylus 22','spot',68,true,[variant('IT0003','17.001A01000',3,150,48,22,[17,21,31],ESM)]),
  family('it28','Stylus 28','spot',72,true,[variant('IT0105','17.002A01000',5.3,150,60,28,[20,27,40,64],E136)]),
  family('it35','Stylus 35','spot',76,true,[variant('IT0208','17.012A01000',8,150,72,35,[22,28,37,46],E140)]),
  family('it30','Aperture','spot',86,true,[variant('IT0305','17.003A01000',5.3,150,65,30,[],E136,MATTE,{beamRangeDeg:[14,28]})]),
  family('pot','Barrel','spot',92,true,[
    variant('PO0015','17.035A01000',15,150,130,45,[19,25,36,50],E140,WHITE),
    variant('PO0220','17.036A01000',20,150,150,55,[23,26,37,56],[145,153,166,166],WHITE)]),
  family('to50','Oculus','spot',96,true,[variant('TO0006','17.006A01000',5.6,150,70,20,[16,25,32,65],E136,MATTE,{sizeEstimated:true})]),
  family('mars','Orb','spot',100,true,[variant('MR0006','17.013A01000',5.6,150,70,45,[19,24,31,43],E136,MATTE,{sizeEstimated:true})]),
  family('to80','Medallion','spot',106,true,[variant('TO0110','17.021A01000',10,150,88,25,[11,24,36,51],E140,WHITE,{sizeEstimated:true})]),
  family('to80-wallwasher','Medallion wall washer','wallwasher',106,true,[variant('TO0210','17.021B01000',10,150,88,25,[],E140,WHITE,{beamDescription:'Wallwasher',sizeEstimated:true})]),
  family('to60','Patera','spot',112,true,[variant('TO0308','17.022A01000',8,150,65,31,[24,28,41,52],E140,WHITE,{sizeEstimated:true})]),
  family('pablo-s','Profile','spot',118,true,[
    variant('PS0003','17.019A01000',3,150,94,18,[],[109,114,118,121],finishes([['Y01','Black']]),{beamRangeDeg:[17,36]}),
    variant('PS0106','17.020A01000',6,150,141,28,[],[109,114,118,121],finishes([['Y01','Black']]),{beamRangeDeg:[20,33]})]),
  family('basilisk','Blade','spot',124,true,[
    variant('BL0006','17.016A04000',6,150,102,13,[27,33,43,55],ESM),
    variant('BL1010','17.017A12000',10,200,34,13,[27,33,43,55],ESM,MATTE,{page:130})]),
  family('roller','Well','spot',136,false,[
    variant('RL0006','17.014A01000',6,150,39,42,[15,22,37,50],E136,WHITE),
    variant('RL0108','17.014A02000',8,150,54,56,[14,28,37,60],[98,105,107,110],WHITE)],AH),
  family('cubilux','Coffer','spot',142,false,[
    variant('CB0006','17.015A04000',6,150,33,48,[34,48],ESM,WHITE),
    variant('CB0110','17.015A09000',10,150,33,67,[34,48],ESM,WHITE)],AH),
  family('lotus','Register','spot',149,false,[
    variant('LT0005','17.237D03000',5,150,30,22,[27,38,50],ESM,WHITE,{bodySize:{w:58,h:30,d:22}}),
    variant('LT0208','17.237D05000',8,150,30,22,[27,38,50],ESM,WHITE,{bodySize:{w:94,h:30,d:22}}),
    variant('LT0415','17.237D10000',15,184,30,22,[27,38,50],ESM,WHITE,{page:150,bodySize:{w:184,h:30,d:22}}),
    variant('LT0107','17.237D04000',6.5,150,30,40,[27,38,50],ESM,WHITE,{page:154,bodySize:{w:40,h:30,d:40}}),
    variant('LT0314','17.237D09000',14,150,30,58,[27,38,50],ESM,WHITE,{page:154,bodySize:{w:58,h:30,d:58}}),
    variant('LT1005','17.237U03000',5,150,21,22,[27,38,50],ESM,WHITE,{page:159,bodySize:{w:58,h:21,d:22}}),
    variant('LT1208','17.237U05000',8,150,21,22,[27,38,50],ESM,WHITE,{page:159,bodySize:{w:94,h:21,d:22}}),
    variant('LT1415','17.237U10000',15,184,21,22,[27,38,50],ESM,WHITE,{page:160,bodySize:{w:184,h:21,d:22}}),
    variant('LT1107','17.237U04000',6.5,150,21,40,[27,38,50],ESM,WHITE,{page:166,bodySize:{w:40,h:21,d:40}}),
    variant('LT1314','17.237U09000',14,150,21,58,[27,38,50],ESM,WHITE,{page:166,bodySize:{w:58,h:21,d:58}})],AH),
  family('cone','Cloche','spot',170,false,[variant('CN0010','17.018B01000',10,150,75,87,[20,28,42,52],E140,WHITE)]),
  family('nod','Oyster','other',178,false,[
    variant('ND0015','17.038A01000',15,150,34,96,[75],[158,160,161,165],WHITE),
    variant('ND0120','17.039A01000',20,150,34,138,[82],[158,160,161,165],WHITE)]),
  family('marmar','Capsule','pendant',182,false,[variant('MM0008',null,8,150,1679,50,[],E140,MATTE,{dropMm:1500,bodySize:{w:50,h:179,d:50},beamDescription:'Spherical light'})]),
  family('luna','Globe','other',189,false,[
    variant('LN0005','17.037A01000',5,150,105,100,[],[119,124,124,136],finishes([['Q03','Matte Black']]),{beamDescription:'Spherical light'}),
    variant('LN0107',null,7,150,126,120,[],[119,124,124,136],finishes([['Q03','Matte Black']]),{beamDescription:'Spherical light'})]),
  family('luna-pendant','Globe pendant','pendant',190,false,[
    variant('LN1005','17.037B01000',5,150,1500,100,[],[119,124,124,136],finishes([['Q03','Matte Black']]),{dropMm:1400,beamDescription:'Spherical light'}),
    variant('LN1107',null,7,150,1820,120,[],[119,124,124,136],finishes([['Q03','Matte Black']]),{dropMm:1700,beamDescription:'Spherical light'})]),
  family('mino','Rod','pendant',197,false,[
    ...[400,600,800].map((h,i) => variant(`MN0${i}06`,`17.033A0${4+i*2}000`,6,150,1500+h,24,[25,34,39,50],E136,finishes([...WHITE.map(f => [f.code,f.name]),['Y09','Gold'],['D05','Rose Gold'],['D02','Chrome']]),{dropMm:1500,bodySize:{w:24,h,d:24}})),
    ...[400,600,800].map((h,i) => variant(`MN0${i+4}10`,`17.034A0${4+i*2}000`,10,150,1500+h,32,[24,30,39,52],E140,finishes([...WHITE.map(f => [f.code,f.name]),['Y09','Gold'],['D05','Rose Gold'],['D02','Chrome']]),{dropMm:1500,page:198,bodySize:{w:32,h,d:32}}))]),
].filter(f => f.variants.length);
export function familyById(id) { return FAMILIES.find(f => f.id === id) ?? null; }
export function variantByCode(code) {
  if (typeof code !== 'string') return null;
  for (const family of FAMILIES) {
    const variant = family.variants.find(v => v.code === code || v.legacyCode === code);
    if (variant) return {family,variant};
  }
  return null;
}
export function accessoriesFor(trackType,role) {
  return ACCESSORIES.filter(a => a.tracks.includes(trackType) && a.role === role);
}
