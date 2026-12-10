// Photographs extracted from the 2026 M7 catalogue. Paths are site-root relative.
// Rebuild with tools/extract_m7_photos.py; source pages: review/v6/photo-sources.json.
import { FAMILIES } from './catalog.js';
export const MODEL_PHOTOS = {
  "SS0006": "assets/m7/photos/SS0006.webp",
  "SL0006": "assets/m7/photos/SL0006.webp",
  "SL0110": "assets/m7/photos/SL0110.webp",
  "SL0215": "assets/m7/photos/SL0215.webp",
  "PA0004": "assets/m7/photos/PA0004.webp",
  "PA0106": "assets/m7/photos/PA0106.webp",
  "PA0210": "assets/m7/photos/PA0210.webp",
  "PV0004": "assets/m7/photos/PV0004.webp",
  "PV0106": "assets/m7/photos/PV0106.webp",
  "PV0215": "assets/m7/photos/PV0215.webp",
  "IT0003": "assets/m7/photos/IT0003.webp",
  "IT0105": "assets/m7/photos/IT0105.webp",
  "IT0208": "assets/m7/photos/IT0208.webp",
  "IT0305": "assets/m7/photos/IT0305.webp",
  "PO0015": "assets/m7/photos/PO0015.webp",
  "PO0220": "assets/m7/photos/PO0220.webp",
  "TO0006": "assets/m7/photos/TO0006.webp",
  "MR0006": "assets/m7/photos/MR0006.webp",
  "TO0110": "assets/m7/photos/TO0110.webp",
  "TO0210": "assets/m7/photos/TO0210.webp",
  "TO0308": "assets/m7/photos/TO0308.webp",
  "PS0003": "assets/m7/photos/PS0003.webp",
  "PS0106": "assets/m7/photos/PS0106.webp",
  "BL0006": "assets/m7/photos/BL0006.webp",
  "BL1010": "assets/m7/photos/BL1010.webp",
  "RL0006": "assets/m7/photos/RL0006.webp",
  "RL0108": "assets/m7/photos/RL0108.webp",
  "CB0006": "assets/m7/photos/CB0006.webp",
  "CB0110": "assets/m7/photos/CB0110.webp",
  "LT0005": "assets/m7/photos/LT0005.webp",
  "LT0208": "assets/m7/photos/LT0208.webp",
  "LT0415": "assets/m7/photos/LT0415.webp",
  "LT0107": "assets/m7/photos/LT0107.webp",
  "LT0314": "assets/m7/photos/LT0314.webp",
  "LT1005": "assets/m7/photos/LT1005.webp",
  "LT1208": "assets/m7/photos/LT1208.webp",
  "LT1415": "assets/m7/photos/LT1415.webp",
  "LT1107": "assets/m7/photos/LT1107.webp",
  "LT1314": "assets/m7/photos/LT1314.webp",
  "CN0010": "assets/m7/photos/CN0010.webp",
  "ND0015": "assets/m7/photos/ND0015.webp",
  "ND0120": "assets/m7/photos/ND0120.webp",
  "MM0008": "assets/m7/photos/MM0008.webp",
  "LN0005": "assets/m7/photos/LN0005.webp",
  "LN0107": "assets/m7/photos/LN0107.webp",
  "LN1005": "assets/m7/photos/LN1005.webp",
  "LN1107": "assets/m7/photos/LN1107.webp",
  "MN0006": "assets/m7/photos/MN0006.webp",
  "MN0106": "assets/m7/photos/MN0106.webp",
  "MN0206": "assets/m7/photos/MN0206.webp",
  "MN0410": "assets/m7/photos/MN0410.webp",
  "MN0510": "assets/m7/photos/MN0510.webp",
  "MN0610": "assets/m7/photos/MN0610.webp"
};
export const FAMILY_PHOTOS = {
  "slash": "assets/m7/photos/SS0006.webp",
  "slit": "assets/m7/photos/SL0006.webp",
  "pan": "assets/m7/photos/PA0004.webp",
  "pivot-160": "assets/m7/photos/PV0004.webp",
  "it22": "assets/m7/photos/IT0003.webp",
  "it28": "assets/m7/photos/IT0105.webp",
  "it35": "assets/m7/photos/IT0208.webp",
  "it30": "assets/m7/photos/IT0305.webp",
  "pot": "assets/m7/photos/PO0015.webp",
  "to50": "assets/m7/photos/TO0006.webp",
  "mars": "assets/m7/photos/MR0006.webp",
  "to80": "assets/m7/photos/TO0110.webp",
  "to80-wallwasher": "assets/m7/photos/TO0210.webp",
  "to60": "assets/m7/photos/TO0308.webp",
  "pablo-s": "assets/m7/photos/PS0003.webp",
  "basilisk": "assets/m7/photos/BL0006.webp",
  "roller": "assets/m7/photos/RL0006.webp",
  "cubilux": "assets/m7/photos/CB0006.webp",
  "lotus": "assets/m7/photos/LT0005.webp",
  "cone": "assets/m7/photos/CN0010.webp",
  "nod": "assets/m7/photos/ND0015.webp",
  "marmar": "assets/m7/photos/MM0008.webp",
  "luna": "assets/m7/photos/LN0005.webp",
  "luna-pendant": "assets/m7/photos/LN1005.webp",
  "mino": "assets/m7/photos/MN0006.webp"
};
export const FINISH_PHOTOS = {
  "pan": {
    "Q03": "assets/m7/photos/pan-q03.webp",
    "Y14": "assets/m7/photos/pan-y14.webp",
    "Y12": "assets/m7/photos/pan-y12.webp",
    "Y15": "assets/m7/photos/pan-y15.webp",
    "Q01": "assets/m7/photos/pan-q01.webp",
    "Y13": "assets/m7/photos/pan-y13.webp"
  },
  "pivot-160": {
    "Q03": "assets/m7/photos/pivot-160-q03.webp",
    "Y14": "assets/m7/photos/pivot-160-y14.webp",
    "Y12": "assets/m7/photos/pivot-160-y12.webp",
    "Y15": "assets/m7/photos/pivot-160-y15.webp",
    "Q01": "assets/m7/photos/pivot-160-q01.webp",
    "Y13": "assets/m7/photos/pivot-160-y13.webp"
  },
  "it22": {
    "Q03": "assets/m7/photos/it22-q03.webp",
    "Y14": "assets/m7/photos/it22-y14.webp",
    "Y12": "assets/m7/photos/it22-y12.webp",
    "Y15": "assets/m7/photos/it22-y15.webp",
    "Q01": "assets/m7/photos/it22-q01.webp",
    "Y13": "assets/m7/photos/it22-y13.webp"
  },
  "it28": {
    "Q03": "assets/m7/photos/it28-q03.webp",
    "Y14": "assets/m7/photos/it28-y14.webp",
    "Y12": "assets/m7/photos/it28-y12.webp",
    "Y15": "assets/m7/photos/it28-y15.webp",
    "Q01": "assets/m7/photos/it28-q01.webp",
    "Y13": "assets/m7/photos/it28-y13.webp"
  },
  "it35": {
    "Y15": "assets/m7/photos/it35-y15.webp",
    "Y13": "assets/m7/photos/it35-y13.webp",
    "Q01": "assets/m7/photos/it35-q01.webp",
    "Q03": "assets/m7/photos/it35-q03.webp",
    "Y14": "assets/m7/photos/it35-y14.webp",
    "Y12": "assets/m7/photos/it35-y12.webp"
  },
  "it30": {
    "Q03": "assets/m7/photos/it30-q03.webp",
    "Y14": "assets/m7/photos/it30-y14.webp",
    "Y12": "assets/m7/photos/it30-y12.webp",
    "Y15": "assets/m7/photos/it30-y15.webp",
    "Q01": "assets/m7/photos/it30-q01.webp",
    "Y13": "assets/m7/photos/it30-y13.webp"
  },
  "pot": {
    "F05": "assets/m7/photos/pot-f05.webp",
    "Y14": "assets/m7/photos/pot-y14.webp",
    "Y12": "assets/m7/photos/pot-y12.webp",
    "Y15": "assets/m7/photos/pot-y15.webp",
    "F04": "assets/m7/photos/pot-f04.webp",
    "Y13": "assets/m7/photos/pot-y13.webp"
  },
  "to50": {
    "Q03": "assets/m7/photos/to50-q03.webp",
    "Y13": "assets/m7/photos/to50-y13.webp",
    "Q01": "assets/m7/photos/to50-q01.webp"
  },
  "mars": {
    "Q03": "assets/m7/photos/mars-q03.webp",
    "Y14": "assets/m7/photos/mars-y14.webp",
    "Y12": "assets/m7/photos/mars-y12.webp",
    "Y15": "assets/m7/photos/mars-y15.webp",
    "Q01": "assets/m7/photos/mars-q01.webp",
    "Y13": "assets/m7/photos/mars-y13.webp"
  },
  "to80": {
    "F05": "assets/m7/photos/to80-f05.webp",
    "Y14": "assets/m7/photos/to80-y14.webp",
    "Y12": "assets/m7/photos/to80-y12.webp",
    "Y15": "assets/m7/photos/to80-y15.webp",
    "F04": "assets/m7/photos/to80-f04.webp",
    "Y13": "assets/m7/photos/to80-y13.webp"
  },
  "to80-wallwasher": {
    "F05": "assets/m7/photos/to80-wallwasher-f05.webp",
    "Y14": "assets/m7/photos/to80-wallwasher-y14.webp",
    "Y12": "assets/m7/photos/to80-wallwasher-y12.webp",
    "Y15": "assets/m7/photos/to80-wallwasher-y15.webp",
    "F04": "assets/m7/photos/to80-wallwasher-f04.webp",
    "Y13": "assets/m7/photos/to80-wallwasher-y13.webp"
  },
  "to60": {
    "F04": "assets/m7/photos/to60-f04.webp",
    "Y13": "assets/m7/photos/to60-y13.webp",
    "F05": "assets/m7/photos/to60-f05.webp",
    "Y14": "assets/m7/photos/to60-y14.webp",
    "Y12": "assets/m7/photos/to60-y12.webp",
    "Y15": "assets/m7/photos/to60-y15.webp"
  },
  "basilisk": {
    "Q03": "assets/m7/photos/basilisk-q03.webp",
    "Y14": "assets/m7/photos/basilisk-y14.webp",
    "Y12": "assets/m7/photos/basilisk-y12.webp",
    "Y15": "assets/m7/photos/basilisk-y15.webp",
    "Q01": "assets/m7/photos/basilisk-q01.webp",
    "Y13": "assets/m7/photos/basilisk-y13.webp"
  },
  "basilisk-linear": {
    "Q03": "assets/m7/photos/basilisk-linear-q03.webp",
    "Y14": "assets/m7/photos/basilisk-linear-y14.webp",
    "Y12": "assets/m7/photos/basilisk-linear-y12.webp",
    "Y15": "assets/m7/photos/basilisk-linear-y15.webp",
    "Q01": "assets/m7/photos/basilisk-linear-q01.webp",
    "Y13": "assets/m7/photos/basilisk-linear-y13.webp"
  },
  "roller": {
    "F05": "assets/m7/photos/roller-f05.webp",
    "Y14": "assets/m7/photos/roller-y14.webp",
    "Y12": "assets/m7/photos/roller-y12.webp",
    "Y15": "assets/m7/photos/roller-y15.webp",
    "F04": "assets/m7/photos/roller-f04.webp",
    "Y13": "assets/m7/photos/roller-y13.webp"
  },
  "cubilux": {
    "Y14": "assets/m7/photos/cubilux-y14.webp",
    "Y12": "assets/m7/photos/cubilux-y12.webp",
    "Y15": "assets/m7/photos/cubilux-y15.webp",
    "F04": "assets/m7/photos/cubilux-f04.webp",
    "F05": "assets/m7/photos/cubilux-f05.webp",
    "Y13": "assets/m7/photos/cubilux-y13.webp"
  },
  "lotus-linear": {
    "Y14": "assets/m7/photos/lotus-linear-y14.webp",
    "Y12": "assets/m7/photos/lotus-linear-y12.webp",
    "Y15": "assets/m7/photos/lotus-linear-y15.webp",
    "F04": "assets/m7/photos/lotus-linear-f04.webp",
    "F05": "assets/m7/photos/lotus-linear-f05.webp",
    "Y13": "assets/m7/photos/lotus-linear-y13.webp"
  },
  "lotus-square": {
    "F05": "assets/m7/photos/lotus-square-f05.webp",
    "Y14": "assets/m7/photos/lotus-square-y14.webp",
    "Y12": "assets/m7/photos/lotus-square-y12.webp",
    "Y15": "assets/m7/photos/lotus-square-y15.webp",
    "F04": "assets/m7/photos/lotus-square-f04.webp",
    "Y13": "assets/m7/photos/lotus-square-y13.webp"
  },
  "lotus-flat-linear": {
    "Y14": "assets/m7/photos/lotus-flat-linear-y14.webp",
    "Y12": "assets/m7/photos/lotus-flat-linear-y12.webp",
    "Y15": "assets/m7/photos/lotus-flat-linear-y15.webp",
    "F04": "assets/m7/photos/lotus-flat-linear-f04.webp",
    "F05": "assets/m7/photos/lotus-flat-linear-f05.webp"
  },
  "lotus-flat-square": {
    "F05": "assets/m7/photos/lotus-flat-square-f05.webp",
    "Y14": "assets/m7/photos/lotus-flat-square-y14.webp",
    "Y12": "assets/m7/photos/lotus-flat-square-y12.webp",
    "Y15": "assets/m7/photos/lotus-flat-square-y15.webp",
    "F04": "assets/m7/photos/lotus-flat-square-f04.webp",
    "Y13": "assets/m7/photos/lotus-flat-square-y13.webp"
  },
  "cone": {
    "F05": "assets/m7/photos/cone-f05.webp",
    "Y14": "assets/m7/photos/cone-y14.webp",
    "Y12": "assets/m7/photos/cone-y12.webp",
    "Y15": "assets/m7/photos/cone-y15.webp",
    "F04": "assets/m7/photos/cone-f04.webp",
    "Y13": "assets/m7/photos/cone-y13.webp"
  },
  "nod": {
    "Y14": "assets/m7/photos/nod-y14.webp",
    "Y12": "assets/m7/photos/nod-y12.webp",
    "Y15": "assets/m7/photos/nod-y15.webp",
    "F05": "assets/m7/photos/nod-f05.webp",
    "F04": "assets/m7/photos/nod-f04.webp",
    "Y13": "assets/m7/photos/nod-y13.webp"
  },
  "marmar": {
    "Y14": "assets/m7/photos/marmar-y14.webp",
    "Y12": "assets/m7/photos/marmar-y12.webp",
    "Y15": "assets/m7/photos/marmar-y15.webp",
    "Q03": "assets/m7/photos/marmar-q03.webp",
    "Q01": "assets/m7/photos/marmar-q01.webp",
    "Y13": "assets/m7/photos/marmar-y13.webp"
  },
  "mino": {
    "Y09": "assets/m7/photos/mino-y09.webp",
    "D02": "assets/m7/photos/mino-d02.webp",
    "F05": "assets/m7/photos/mino-f05.webp",
    "Y14": "assets/m7/photos/mino-y14.webp",
    "Y12": "assets/m7/photos/mino-y12.webp",
    "Y15": "assets/m7/photos/mino-y15.webp",
    "D05": "assets/m7/photos/mino-d05.webp",
    "F04": "assets/m7/photos/mino-f04.webp",
    "Y13": "assets/m7/photos/mino-y13.webp"
  }
};
export const MOOD_PHOTOS = {
  "slash": "assets/m7/mood/slash.webp",
  "slit": "assets/m7/mood/slit.webp",
  "pan": "assets/m7/mood/pan.webp",
  "pivot-160": "assets/m7/mood/pivot-160.webp",
  "it22": "assets/m7/mood/it22.webp",
  "it28": "assets/m7/mood/it28.webp",
  "it35": "assets/m7/mood/it35.webp",
  "it30": "assets/m7/mood/it30.webp",
  "pot": "assets/m7/mood/pot.webp",
  "to50": "assets/m7/mood/to50.webp",
  "mars": "assets/m7/mood/mars.webp",
  "to80": "assets/m7/mood/to80.webp",
  "to80-wallwasher": "assets/m7/mood/to80-wallwasher.webp",
  "to60": "assets/m7/mood/to60.webp",
  "pablo-s": "assets/m7/mood/pablo-s.webp",
  "basilisk": "assets/m7/mood/basilisk.webp",
  "roller": "assets/m7/mood/roller.webp",
  "cubilux": "assets/m7/mood/cubilux.webp",
  "lotus": "assets/m7/mood/lotus.webp",
  "cone": "assets/m7/mood/cone.webp",
  "nod": "assets/m7/mood/nod.webp",
  "marmar": "assets/m7/mood/marmar.webp",
  "luna": "assets/m7/mood/luna.webp",
  "luna-pendant": "assets/m7/mood/luna-pendant.webp",
  "mino": "assets/m7/mood/mino.webp"
};

function finishKey(finish, variant) {
  if (typeof finish !== 'string') return null;
  const option = variant?.finishes.find(f => f.code.toLowerCase() === finish.toLowerCase() || f.name.toLowerCase() === finish.toLowerCase());
  return option?.code ?? finish.toUpperCase();
}
function finishFamily(family, model) {
  if (family.id === 'basilisk' && model === 'BL1010') return 'basilisk-linear';
  if (family.id === 'lotus') {
    const flat = ['LT1005','LT1208','LT1415','LT1107','LT1314'].includes(model);
    const square = ['LT0107','LT0314','LT1107','LT1314'].includes(model);
    return `lotus-${flat ? 'flat-' : ''}${square ? 'square' : 'linear'}`;
  }
  return family.id;
}
// Variant finish -> shared finish photo -> variant photo -> family photo -> null.
// A finish-page photo may represent several sizes, as it does in the catalogue.
// The page's BUILD (this module is loaded as photos.js?v=BUILD): photos carry it too, so a redrawn
// photo is never served from the browser's cache. Empty in node tests.
const V = (() => { try { return new URL(import.meta.url).search; } catch { return ''; } })();
const versioned = (u) => (u && V ? `${u}${V}` : u);

export function photoFor(codeOrModel, finish) {
  if (typeof codeOrModel !== 'string') return null;
  for (const family of FAMILIES) {
    const variant = family.variants.find(v => v.model === codeOrModel || v.code === codeOrModel);
    if (!variant && family.id !== codeOrModel) continue;
    const chosen = variant ?? family.variants[0];
    const key = finishKey(finish, chosen);
    return versioned(FINISH_PHOTOS[finishFamily(family, chosen.model)]?.[key]
      ?? MODEL_PHOTOS[chosen.model] ?? FAMILY_PHOTOS[family.id] ?? null);
  }
  return null;
}
// Card photo: the whole product with its track adapter on top (assets/m7/photos-full/, made by
// tools/m7_full_photos.py). In-track linears are their own bar, so they keep the plain photo.
export function cardPhotoFor(codeOrModel, finish) {
  const url = photoFor(codeOrModel, finish);
  const family = FAMILIES.find(f => f.id === codeOrModel || f.variants.some(v => v.model === codeOrModel || v.code === codeOrModel));
  return url && family && family.type !== 'linear' ? url.replace('assets/m7/photos/', 'assets/m7/photos-full/') : url;
}
export function moodFor(familyId) { return MOOD_PHOTOS[familyId] ?? null; }
