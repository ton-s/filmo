import { ICONS } from './icons.js';

/**
 * Petit utilitaire de création de DOM (hyperscript).
 * Tout le texte passe par des nœuds texte : pas d'injection HTML possible
 * à partir de données externes (titres, noms de chaînes, descriptions…).
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  appendChildren(el, children);
  return el;
}

function appendChildren(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function icon(name, cls = '') {
  const s = document.createElement('span');
  s.className = cls ? `ico ${cls}` : 'ico';
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  return s;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

export function fmtTime(s) {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return hh ? `${hh}:${p(mm)}:${p(ss)}` : `${mm}:${p(ss)}`;
}

export function fmtRuntime(min) {
  if (!min) return '';
  const hh = Math.floor(min / 60);
  const mm = min % 60;
  return hh ? `${hh} h ${String(mm).padStart(2, '0')}` : `${mm} min`;
}

export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** N'autorise que http(s) — protège les attributs href/src construits avec des données externes. */
export function safeUrl(u) {
  try {
    const url = new URL(u, location.href);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

/** Convertit un fragment HTML externe en texte brut, sans l'exécuter. */
export function stripHtml(s) {
  if (!s) return '';
  if (Array.isArray(s)) s = s.join('\n');
  const doc = new DOMParser().parseFromString(String(s).replace(/<br\s*\/?>/gi, '\n'), 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

export function img(src, alt = '', cls = '') {
  if (!src) return null;
  const el = h('img', { src, alt, class: cls || null, loading: 'lazy', decoding: 'async', draggable: 'false' });
  el.addEventListener('error', () => el.classList.add('img-broken'), { once: true });
  el.addEventListener('load', () => el.classList.add('img-loaded'), { once: true });
  return el;
}

export function isTvDevice() {
  return /SmartTV|SMART-TV|Tizen|Web0S|webOS|NetCast|AFT[A-Z]|BRAVIA|Android TV|GoogleTV|HbbTV|CrKey|Viera|Roku|PhilipsTV|VIDAA|Hisense/i.test(
    navigator.userAgent,
  );
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function withTimeout(p, ms) {
  return Promise.race([p, sleep(ms)]);
}
