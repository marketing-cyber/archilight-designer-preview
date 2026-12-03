// Layout ⇄ URL fragment (v6 share link, js/m7/layout.js). Bad, old (v5) or unknown links never
// crash the page: they open an empty room with a one-line notice.
import { ROOMS } from './rooms.js';
import { encodeLayout, decodeLayout } from './m7/layout.js';
import { variantByCode } from './m7/catalog.js';
import { roomLayout, setRoomSize, fittedNotice } from './tracks.js';

export const encodeState = (L) => encodeLayout(L);

const BROKEN = 'This link could not be opened, so the room starts empty.';
export const UNKNOWN = 'This link has lights that are not in the M7 range, so the room starts empty.';

// Light codes in a v6 payload, read without the core decoder (which drops unknown codes and keeps
// the rest). Version A opens such links empty instead of half full.
function linkCodes(str) {
  try {
    const b64 = String(str).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const p = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return Array.isArray(p?.l) ? p.l.map((l) => (Array.isArray(l) ? l[3] : undefined)) : [];
  } catch { return []; }
}

export function decodeState(str) {
  const fallback = { key: 'living', sizeM: ROOMS.living.size };
  const r = decodeLayout(str, fallback);
  if (r.notice === BROKEN || !r.layout) return { layout: roomLayout('living'), notice: BROKEN };
  let L = r.layout;
  let notice = r.notice;
  if (linkCodes(str).some((c) => !variantByCode(c))) {
    L = { ...L, tracks: [], lights: [] };
    notice = UNKNOWN;
  }
  if (!ROOMS[L.room.key]) {
    L = { ...L, room: { ...L.room, key: 'living' } };
    notice ||= 'Some parts of this link are no longer available and were left out.';
  }
  // Sizes inside the room limits; windows and doors as the room draws them (setRoomSize). A track
  // past its wall (an older link) is shortened or moved in, and the notice says so.
  const out = setRoomSize(L, { length: L.room.length / 1000, width: L.room.width / 1000, height: L.room.height / 1000 });
  const fitted = fittedNotice(L, out);
  return { layout: out, notice: [notice, fitted].filter(Boolean).join(' ') || null };
}
