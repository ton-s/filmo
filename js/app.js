import { h, icon, isTvDevice, withTimeout } from './dom.js';
import { initSpatial, focusFirst, captureState, restoreState, setKbd } from './spatial.js';
import { clearOverlays, dismissTop } from './overlay.js';
import { settings, on } from './store.js';
import { errorBox, toast } from './ui.js';

import home from './views/home.js';
import browse from './views/browse.js';
import detail from './views/detail.js';
import search from './views/search.js';
import live from './views/live.js';
import free from './views/free.js';
import freeDetail from './views/free-detail.js';
import mylist from './views/mylist.js';
import settingsView from './views/settings.js';

const NAV = [
  { href: '#/', label: 'Accueil', icon: 'home', match: /^\/$/, mobile: 'bottom' },
  { href: '#/search', label: 'Recherche', icon: 'search', match: /^\/search/, mobile: 'top' },
  { href: '#/movies', label: 'Films', icon: 'film', match: /^\/(movies|movie\/)/, mobile: 'bottom' },
  { href: '#/tv', label: 'Séries', icon: 'tv', match: /^\/tv(\/|$)/, mobile: 'bottom' },
  { href: '#/live', label: 'TV en direct', short: 'Direct', icon: 'live', match: /^\/live/, mobile: 'bottom' },
  { href: '#/free', label: 'Films libres', short: 'Libres', icon: 'free', match: /^\/free/, mobile: 'bottom' },
  { href: '#/list', label: 'Ma liste', icon: 'bookmark', match: /^\/list/, mobile: 'bottom' },
  { href: '#/settings', label: 'Réglages', icon: 'settings', match: /^\/settings/, mobile: 'top' },
];

const ROUTES = [
  [/^\/$/, home],
  [/^\/movies$/, browse('movie')],
  [/^\/tv$/, browse('tv')],
  [/^\/(movie|tv)\/(\d+)$/, detail],
  [/^\/search$/, search],
  [/^\/live$/, live],
  [/^\/free$/, free],
  [/^\/free\/(.+)$/, freeDetail],
  [/^\/list$/, mylist],
  [/^\/settings$/, settingsView],
];

/* ---------------- Navigation (menu latéral + barres mobiles) ---------------- */
function logo() {
  return h('span', { class: 'logo' }, h('span', { class: 'logo-mark' }, icon('play')), h('span', { class: 'logo-text' }, 'filmo'));
}

function buildChrome() {
  const side = h(
    'nav',
    { class: 'sidenav', 'aria-label': 'Navigation principale', 'data-nav-group': '', 'data-nav-lock': 'y' },
    h('a', { href: '#/', class: 'sidenav-logo', tabindex: '-1', 'aria-label': 'Filmo — accueil' }, logo()),
    h(
      'div',
      { class: 'sidenav-items' },
      NAV.filter((n) => n.href !== '#/settings').map((n) => h('a', { href: n.href, class: 'nav-item', 'data-match': n.match.source }, icon(n.icon), h('span', { class: 'nav-label' }, n.label))),
    ),
    h('div', { class: 'sidenav-foot' }, NAV.filter((n) => n.href === '#/settings').map((n) => h('a', { href: n.href, class: 'nav-item', 'data-match': n.match.source }, icon(n.icon), h('span', { class: 'nav-label' }, n.label)))),
  );
  const top = h(
    'header',
    { class: 'topbar' },
    h('a', { href: '#/', class: 'topbar-logo', 'aria-label': 'Filmo — accueil' }, logo()),
    h(
      'div',
      { class: 'topbar-actions' },
      NAV.filter((n) => n.mobile === 'top').map((n) => h('a', { href: n.href, class: 'top-item', 'aria-label': n.label, 'data-match': n.match.source }, icon(n.icon))),
    ),
  );
  const bottom = h(
    'nav',
    { class: 'bottomnav', 'aria-label': 'Navigation' },
    NAV.filter((n) => n.mobile === 'bottom').map((n) => h('a', { href: n.href, class: 'bottom-item', 'data-match': n.match.source }, icon(n.icon), h('span', null, n.short || n.label))),
  );
  const app = document.getElementById('app');
  app.prepend(side, top);
  app.append(bottom);
}

function updateNav(path) {
  document.querySelectorAll('[data-match]').forEach((a) => {
    const active = new RegExp(a.dataset.match).test(path);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

/* ---------------- Routeur ---------------- */
const stack = [];
const states = new Map();
let current = { hash: null, cleanup: null };
let token = 0;

function parse(hash) {
  const raw = (hash || '#/').replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path: path || '/', query: new URLSearchParams(qs || '') };
}

export function replaceHash(hash) {
  history.replaceState(history.state, '', hash);
  if (stack.length) stack[stack.length - 1] = hash;
  current.hash = hash;
}

export function goBack() {
  if (dismissTop()) return;
  if (stack.length > 1) history.back();
  else if (parse(location.hash).path !== '/') location.hash = '#/';
}

async function route() {
  const hash = location.hash || '#/';
  if (hash === current.hash) return;
  const isBack = stack.length > 1 && stack[stack.length - 2] === hash;
  if (current.hash) states.set(current.hash, captureState());
  if (isBack) stack.pop();
  else stack.push(hash);
  if (stack.length > 50) stack.shift();

  try {
    current.cleanup?.();
  } catch (e) {
    console.error(e);
  }
  clearOverlays();
  const { path, query } = parse(hash);
  const view = document.getElementById('view');
  view.replaceChildren();
  window.scrollTo(0, 0);
  updateNav(path);
  const my = ++token;
  current = { hash, cleanup: null };

  let fn = null;
  let params = [];
  for (const [re, v] of ROUTES) {
    const m = path.match(re);
    if (m) {
      fn = v;
      params = m.slice(1).map(decodeURIComponent);
      break;
    }
  }
  const root = h('div', { class: 'page' });
  view.append(root);
  let res;
  try {
    res = fn ? await fn(root, params, query) : root.append(errorBox(new Error('Page introuvable.')));
  } catch (e) {
    console.error(e);
    root.replaceChildren(errorBox(e, () => location.reload()));
  }
  if (my !== token) {
    res?.cleanup?.();
    return;
  }
  current.cleanup = res?.cleanup || null;
  const st = isBack ? states.get(hash) : null;
  if (res?.ready) await withTimeout(res.ready.catch(() => {}), 2500);
  if (my !== token) return;
  if (st && restoreState(st, view)) return;
  if (document.body.classList.contains('kbd')) focusFirst(view);
}

/* ---------------- Mode TV ---------------- */
function applyTvMode() {
  const mode = settings.get().tvMode;
  const tv = mode === 'on' || (mode === 'auto' && isTvDevice());
  document.body.classList.toggle('tv', tv);
  document.body.classList.toggle('tv-lite', tv);
  if (tv) setKbd(true);
}

/* ---------------- Démarrage ---------------- */
function start() {
  buildChrome();
  applyTvMode();
  on('settings', applyTvMode);
  initSpatial({ onBack: goBack });
  window.addEventListener('hashchange', route);
  route();

  window.addEventListener('offline', () => toast('Connexion perdue — mode hors ligne'));
  window.addEventListener('online', () => toast('De retour en ligne'));

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker non enregistré', e));
  }
}

start();
