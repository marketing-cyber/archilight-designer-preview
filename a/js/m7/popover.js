// One small popover for both M7 planners: the words behind an (i) button. No library.
// Click or tap the button to open; Esc, a click outside or the button again closes. One open at a
// time. Opening moves focus into the popover; Esc gives focus back to its button.
// Plus a tip for icon-only buttons on touch screens: press and hold shows the button's label
// (a mouse gets the title tooltip).
import { icon } from './icons.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The (i) button and its popover. `html` is trusted markup (callers escape their own text).
// `id` must be unique on the page; `label` names both (e.g. "About the light level").
export function infoButton(id, label, html, { cls = '' } = {}) {
  return `<span class="pop-wrap${cls ? ` ${cls}` : ''}"><button type="button" class="info-btn" data-pop="${esc(id)}" aria-expanded="false" aria-controls="pop-${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}" data-tip>${icon('info')}</button><span class="pop" id="pop-${esc(id)}" role="dialog" aria-label="${esc(label)}" tabindex="-1" hidden>${html}</span></span>`;
}

let openBtn = null;

export function closePopover({ focus = false } = {}) {
  const b = openBtn;
  openBtn = null;
  if (!b) return;
  b.setAttribute('aria-expanded', 'false');
  const pop = b.ownerDocument.getElementById(b.getAttribute('aria-controls'));
  if (pop) pop.hidden = true;
  if (focus && b.isConnected) b.focus();
}

function open(b) {
  closePopover();
  const doc = b.ownerDocument;
  const pop = doc.getElementById(b.getAttribute('aria-controls'));
  if (!pop) return;
  openBtn = b;
  b.setAttribute('aria-expanded', 'true');
  pop.hidden = false;
  // Keep it inside the window: start under the button, slide left or right as needed.
  pop.classList.remove('pop-up');
  pop.style.left = '0px';
  pop.style.maxHeight = '';
  // Sideways: inside the window and inside the panel it is in (a panel must never scroll sideways).
  const r = pop.getBoundingClientRect(), { left, right } = visibleBox(b);
  const shift = r.right > right - 8 ? right - 8 - r.right : r.left < left + 8 ? left + 8 - r.left : 0;
  pop.style.left = `${Math.round(shift)}px`;
  // Up or down: whichever side has room for all of it (below first). If neither does, the side
  // with more room, with a scroll inside the popover. Room ends at a scrolling panel's edge, and at
  // the window's scroll-padding (a sticky 3D view or footer bar).
  const { top, bottom } = visibleBox(b), br = b.getBoundingClientRect(), h = pop.scrollHeight + 2;
  const below = bottom - br.bottom - 14, above = br.top - top - 14;
  if (h > below && above > below) pop.classList.add('pop-up');
  const room = pop.classList.contains('pop-up') ? above : below;
  if (h > room) pop.style.maxHeight = `${Math.max(120, Math.floor(room))}px`;
  pop.scrollIntoView?.({ block: 'nearest' });
  pop.focus({ preventScroll: true });
}

// The part of the window where `el` can be seen: inside every scrolling ancestor, between the page's
// scroll-padding-top and scroll-padding-bottom (sticky bars set these).
function visibleBox(el) {
  const doc = el.ownerDocument, win = doc.defaultView;
  const cs = win.getComputedStyle(doc.documentElement);
  let top = parseFloat(cs.scrollPaddingTop) || 0, bottom = win.innerHeight - (parseFloat(cs.scrollPaddingBottom) || 0);
  let left = 0, right = doc.documentElement.clientWidth;
  for (let p = el.parentElement; p && p !== doc.body; p = p.parentElement) {
    const s = win.getComputedStyle(p), r = p.getBoundingClientRect();
    if (/(auto|scroll|hidden|clip)/.test(s.overflowY)) { top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); }
    if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) { left = Math.max(left, r.left); right = Math.min(right, r.right); }
  }
  return { top, bottom, left, right };
}

// Call once per document. Works for buttons added later (delegated).
export function initPopovers(doc = document) {
  if (doc.__m7Popovers) return;
  doc.__m7Popovers = true;
  doc.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-pop]');
    if (b) {
      e.preventDefault();
      if (openBtn === b) closePopover({ focus: true }); else open(b);
      return;
    }
    // A click outside the open popover closes it (a click inside it does not).
    // A target no longer on the page was inside a popover whose content was just redrawn.
    if (openBtn && e.target.isConnected !== false && !e.target.closest?.('.pop')) closePopover();
  });
  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openBtn) { e.stopPropagation(); closePopover({ focus: true }); }
  }, true);
  // The panel re-renders: a popover whose button is gone is closed.
  doc.addEventListener('focusin', () => { if (openBtn && !openBtn.isConnected) openBtn = null; });
  initTips(doc);
}

// Touch: press and hold an icon-only control ([data-tip]) for its label. The hold only names the
// control: the click that follows it is dropped, so holding Remove never removes. A finger that
// moves more than 10 px (a scroll) cancels the hold.
function initTips(doc) {
  let timer = 0, tip = null, hideTimer = 0, start = null, swallow = false;
  const hide = () => { tip?.remove(); tip = null; };
  doc.addEventListener('pointerdown', (e) => {
    swallow = false;
    if (e.pointerType === 'mouse') return;
    const el = e.target.closest?.('[data-tip]');
    if (!el) return;
    clearTimeout(timer);
    start = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => {
      hide();
      const text = el.getAttribute('aria-label') || el.getAttribute('title');
      if (!text || !el.isConnected) return;
      swallow = true;
      tip = doc.createElement('div');
      tip.className = 'touch-tip';
      tip.setAttribute('role', 'tooltip');
      tip.textContent = text;
      doc.body.appendChild(tip);
      const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect(), w = doc.documentElement.clientWidth;
      tip.style.left = `${Math.round(Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), w - t.width - 8))}px`;
      tip.style.top = `${Math.round(r.top - t.height - 8 < 8 ? r.bottom + 8 : r.top - t.height - 8)}px`;
      clearTimeout(hideTimer);
      hideTimer = setTimeout(hide, 1800);
    }, 450);
  });
  const cancel = () => { clearTimeout(timer); start = null; };
  doc.addEventListener('pointerup', cancel);
  doc.addEventListener('pointercancel', () => { cancel(); swallow = false; });
  doc.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || !start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel();
  });
  // A long press opens no context menu on these controls, and its click does nothing.
  doc.addEventListener('contextmenu', (e) => { if (e.target.closest?.('[data-tip]')) e.preventDefault(); });
  doc.addEventListener('click', (e) => {
    if (!swallow) return;
    swallow = false;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  doc.addEventListener('scroll', hide, true);
}
