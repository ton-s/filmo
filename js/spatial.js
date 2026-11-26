// Navigation spatiale (flèches / télécommande / croix directionnelle).
// Choisit l'élément focalisable le plus proche dans la direction demandée.

const KEY_DIR = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Up: 'up', Down: 'down', Left: 'left', Right: 'right' };
const CODE_DIR = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
const BACK_CODES = new Set([461, 10009, 166, 27]);
const SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const traps = [];
const groupMemory = new WeakMap();
let lastContentFocus = null;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function dirOf(e) {
  return KEY_DIR[e.key] || CODE_DIR[e.keyCode] || null;
}
export function isBack(e) {
  return e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || e.key === 'Back' || BACK_CODES.has(e.keyCode);
}
const isTextInput = (el) =>
  el && ((el.tagName === 'INPUT' && !/^(button|checkbox|radio|range|submit|file|color)$/i.test(el.type)) || el.tagName === 'TEXTAREA');

/** Un calque (lecteur…) peut intercepter toutes les touches. */
export function pushTrap(fn) {
  traps.push(fn);
  return () => {
    const i = traps.indexOf(fn);
    if (i >= 0) traps.splice(i, 1);
  };
}

export function setKbd(on) {
  document.body.classList.toggle('kbd', on);
}

export function initSpatial({ onBack }) {
  window.addEventListener(
    'keydown',
    (e) => {
      const dir = dirOf(e);
      if (dir || e.key === 'Enter' || e.key === 'Tab') setKbd(true);
      if (traps.length) {
        if (traps[traps.length - 1](e)) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      const t = document.activeElement;
      const textInput = isTextInput(t);
      if (isBack(e)) {
        if (textInput && e.key === 'Backspace') return;
        if (textInput && e.key === 'Escape' && t.value) {
          t.value = '';
          t.dispatchEvent(new Event('input', { bubbles: true }));
          e.preventDefault();
          return;
        }
        e.preventDefault();
        onBack();
        return;
      }
      if (e.key === 'Backspace' && !textInput) {
        e.preventDefault();
        onBack();
        return;
      }
      if (!dir) return;
      if (textInput && (dir === 'left' || dir === 'right')) {
        const len = t.value.length;
        const atStart = t.selectionStart === 0 && t.selectionEnd === 0;
        const atEnd = t.selectionStart === len && t.selectionEnd === len;
        if ((dir === 'left' && !atStart) || (dir === 'right' && !atEnd)) return;
      }
      e.preventDefault();
      move(dir);
    },
    true,
  );

  const pointer = () => setKbd(false);
  window.addEventListener('mousedown', pointer, { passive: true });
  window.addEventListener('touchstart', pointer, { passive: true });

  document.addEventListener('focusin', (e) => {
    const el = e.target;
    const g = el.closest?.('[data-nav-group]');
    if (g) groupMemory.set(g, el);
    if (!el.closest?.('.sidenav, .modal')) lastContentFocus = el;
  });
}

function scope() {
  const modals = document.querySelectorAll('#modal-root .modal');
  return modals.length ? modals[modals.length - 1] : document.body;
}

function visibleRect(el) {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  return r;
}

function candidates(root, exclude) {
  const out = [];
  for (const el of root.querySelectorAll(SELECTOR)) {
    if (el === exclude || el.closest('[inert], [hidden], [data-nav-skip]')) continue;
    const r = visibleRect(el);
    if (!r) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden') continue;
    out.push({ el, r });
  }
  return out;
}

function score(a, b, dir) {
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  const bx = b.left + b.width / 2;
  const by = b.top + b.height / 2;
  let main, cross, center;
  switch (dir) {
    case 'right':
      if (bx <= ax + 1 || b.right <= a.right - 1) return Infinity;
      main = Math.max(0, b.left - a.right);
      cross = gap(a.top, a.bottom, b.top, b.bottom);
      center = Math.abs(by - ay);
      return main + cross * 4 + center * 0.4;
    case 'left':
      if (bx >= ax - 1 || b.left >= a.left + 1) return Infinity;
      main = Math.max(0, a.left - b.right);
      cross = gap(a.top, a.bottom, b.top, b.bottom);
      center = Math.abs(by - ay);
      return main + cross * 4 + center * 0.4;
    case 'down':
      if (by <= ay + 1 || b.bottom <= a.bottom - 1) return Infinity;
      main = Math.max(0, b.top - a.bottom);
      cross = gap(a.left, a.right, b.left, b.right);
      center = Math.abs(bx - ax);
      return main + cross * 2 + center * 0.25;
    case 'up':
      if (by >= ay - 1 || b.top >= a.top + 1) return Infinity;
      main = Math.max(0, a.top - b.bottom);
      cross = gap(a.left, a.right, b.left, b.right);
      center = Math.abs(bx - ax);
      return main + cross * 2 + center * 0.25;
  }
  return Infinity;
}
const gap = (a1, a2, b1, b2) => Math.max(0, Math.max(a1, b1) - Math.min(a2, b2));

function inViewport(el) {
  const r = el.getBoundingClientRect();
  return r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight && r.width > 0;
}

export function move(dir) {
  const root = scope();
  let cur = document.activeElement;
  if (!cur || cur === document.body || !root.contains(cur) || !visibleRect(cur)) {
    focusFirst(root === document.body ? document.getElementById('view') : root);
    return;
  }
  const curGroup = cur.closest('[data-nav-group]');
  // Groupes « verrouillés » verticalement (menu latéral)
  const lockY = cur.closest('[data-nav-lock="y"]');
  let list = candidates(root, cur);
  if (lockY && (dir === 'up' || dir === 'down')) list = list.filter((c) => lockY.contains(c.el));
  const a = cur.getBoundingClientRect();
  let best = null;
  let bestScore = Infinity;
  for (const c of list) {
    const s = score(a, c.r, dir);
    if (s < bestScore) {
      bestScore = s;
      best = c.el;
    }
  }
  if (!best) return;
  // Entrée dans un autre groupe : retrouve le dernier élément visité de ce groupe.
  const g = best.closest('[data-nav-group]');
  if (g && g !== curGroup) {
    const mem = groupMemory.get(g);
    if (g.matches('.sidenav')) {
      best = g.querySelector('[aria-current="page"]') || best;
    } else if (mem && mem.isConnected && g.contains(mem) && inViewport(mem) && visibleRect(mem)) {
      best = mem;
    }
  }
  // Sortie du menu latéral vers le contenu : retour au dernier élément du contenu.
  if (cur.closest('.sidenav') && dir === 'right' && lastContentFocus?.isConnected && inViewport(lastContentFocus) && visibleRect(lastContentFocus)) {
    best = lastContentFocus;
  }
  focusEl(best);
}

export function focusEl(el, { scroll = true } = {}) {
  if (!el) return;
  el.focus({ preventScroll: true });
  if (scroll) scrollToEl(el);
}

export function focusFirst(root) {
  if (!root) return;
  const pref = root.querySelector('[data-autofocus]');
  const target = pref && visibleRect(pref) ? pref : candidates(root, null)[0]?.el;
  if (target) focusEl(target);
}

function behavior() {
  return reduceMotion.matches || document.body.classList.contains('tv-lite') ? 'auto' : 'smooth';
}

export function scrollToEl(el) {
  const b = behavior();
  // Défilement horizontal des rangées
  const row = el.closest('.row-scroller, .chips-scroller');
  if (row) {
    const r = el.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    const pad = Math.min(80, rr.width * 0.08);
    if (r.left < rr.left + pad) row.scrollBy({ left: r.left - rr.left - pad, behavior: b });
    else if (r.right > rr.right - pad) row.scrollBy({ left: r.right - rr.right + pad, behavior: b });
  }
  if (el.closest('.sidenav, .bottomnav, .topbar')) return;
  // Défilement vertical dans un conteneur (modale)
  const sc = el.closest('[data-scroll-y]');
  if (sc) {
    const r = el.getBoundingClientRect();
    const sr = sc.getBoundingClientRect();
    if (r.top < sr.top + 40) sc.scrollBy({ top: r.top - sr.top - 40, behavior: b });
    else if (r.bottom > sr.bottom - 40) sc.scrollBy({ top: r.bottom - sr.bottom + 40, behavior: b });
    return;
  }
  if (el.closest('[data-scroll-top]')) {
    window.scrollTo({ top: 0, behavior: b });
    return;
  }
  const target = el.closest('[data-nav-row]') || el;
  const tr = target.getBoundingClientRect();
  const vh = innerHeight;
  const topZone = vh * 0.12;
  const bottomZone = vh * 0.9;
  if (tr.height > vh * 0.8) {
    const r = el.getBoundingClientRect();
    if (r.top < topZone || r.bottom > bottomZone) window.scrollBy({ top: r.top - vh * 0.3, behavior: b });
  } else if (tr.top < topZone || tr.bottom > bottomZone) {
    window.scrollBy({ top: tr.top - vh * 0.18, behavior: b });
  }
}

/* -------- Sauvegarde / restauration de la position (retour arrière) -------- */
export function captureState() {
  const a = document.activeElement;
  const row = a?.closest?.('[data-nav-row]');
  const scroller = a?.closest?.('.row-scroller');
  return {
    y: scrollY,
    key: a?.dataset?.key || null,
    rowId: row?.id || null,
    rowX: scroller ? scroller.scrollLeft : 0,
    kbd: document.body.classList.contains('kbd'),
  };
}

export function restoreState(st, view) {
  if (st.rowId) {
    const sc = document.getElementById(st.rowId)?.querySelector('.row-scroller');
    if (sc) sc.scrollLeft = st.rowX;
  }
  window.scrollTo(0, st.y);
  if (st.key) {
    const sel = `[data-key="${CSS.escape(st.key)}"]`;
    const el = (st.rowId && document.getElementById(st.rowId)?.querySelector(sel)) || view.querySelector(sel);
    if (el) {
      el.focus({ preventScroll: true });
      return true;
    }
  }
  return false;
}
