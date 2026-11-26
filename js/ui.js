// Composants d'interface réutilisables.
import { h, icon, img, safeUrl } from './dom.js';
import { pushOverlay } from './overlay.js';
import { focusFirst, focusEl } from './spatial.js';
import { keyOf, myList } from './store.js';

export function hrefOf(item) {
  if (item.type === 'movie') return `#/movie/${item.id}`;
  if (item.type === 'tv') return `#/tv/${item.id}`;
  if (item.type === 'ia') return `#/free/${encodeURIComponent(item.id)}`;
  return '#/';
}

const TYPE_LABEL = { movie: 'Film', tv: 'Série', ia: 'Libre' };

export function card(item, variant = 'poster') {
  const src = variant === 'wide' ? item.backdrop || item.poster : item.poster || item.backdrop;
  const sub = [item.year, item.sub || (variant === 'wide' ? TYPE_LABEL[item.type] : '')].filter(Boolean).join(' · ');
  return h(
    'a',
    { href: hrefOf(item), class: `card card-${variant}`, 'data-key': keyOf(item), 'aria-label': `${item.title}${item.year ? ', ' + item.year : ''}` },
    h(
      'div',
      { class: 'card-media' },
      h('div', { class: 'card-fallback' }, h('span', null, item.title)),
      img(src),
      item.rating >= 0.1 && variant === 'poster' ? h('span', { class: 'card-rating' }, icon('star'), item.rating.toFixed(1)) : null,
      item.progress ? h('div', { class: 'card-progress' }, h('span', { style: { width: Math.round(item.progress * 100) + '%' } })) : null,
      variant === 'wide' && item.progress ? h('span', { class: 'card-play' }, icon('play')) : null,
    ),
    h('div', { class: 'card-info' }, h('div', { class: 'card-title' }, item.title), sub ? h('div', { class: 'card-sub' }, sub) : null),
  );
}

export function moreCard(href, label = 'Tout voir') {
  return h('a', { href, class: 'card card-more' }, h('div', { class: 'card-media' }, h('span', { class: 'more-inner' }, icon('chevR'), label)));
}

export function skeletons(n, variant = 'poster') {
  return Array.from({ length: n }, () =>
    h('div', { class: `card card-${variant} skeleton`, 'aria-hidden': 'true' }, h('div', { class: 'card-media' }), h('div', { class: 'card-info' }, h('div', { class: 'sk-line' }))),
  );
}

/**
 * Rangée horizontale (« rail ») de cartes.
 * @param {{id:string,title:string,items?:any[],loader?:()=>Promise<any>,variant?:string,more?:string,subtitle?:string}} o
 */
export function row(o) {
  const variant = o.variant || 'poster';
  const scroller = h('div', { class: 'row-scroller', 'data-nav-group': '' });
  const prev = h('button', { class: 'row-arrow prev', tabindex: '-1', 'aria-label': 'Précédent', onclick: () => page(-1) }, icon('chevL'));
  const next = h('button', { class: 'row-arrow next', tabindex: '-1', 'aria-label': 'Suivant', onclick: () => page(1) }, icon('chevR'));
  const sec = h(
    'section',
    { class: `row row-${variant}`, id: 'row-' + o.id, 'data-nav-row': '' },
    h(
      'div',
      { class: 'row-head' },
      h('h2', { class: 'row-title' }, o.title, o.subtitle ? h('small', null, o.subtitle) : null),
      o.more ? h('a', { href: o.more, class: 'row-more', tabindex: '-1' }, 'Tout voir', icon('chevR')) : null,
    ),
    h('div', { class: 'row-body' }, prev, scroller, next),
  );
  function page(d) {
    scroller.scrollBy({ left: d * scroller.clientWidth * 0.85, behavior: 'smooth' });
  }
  function arrows() {
    const max = scroller.scrollWidth - scroller.clientWidth - 4;
    prev.classList.toggle('hidden', scroller.scrollLeft <= 4);
    next.classList.toggle('hidden', scroller.scrollLeft >= max);
  }
  scroller.addEventListener('scroll', arrows, { passive: true });
  const fill = (items) => {
    if (!items || !items.length) {
      sec.remove();
      return;
    }
    scroller.replaceChildren(...items.map((i) => (o.render ? o.render(i) : card(i, variant))));
    if (o.more) scroller.append(moreCard(o.more));
    requestAnimationFrame(arrows);
  };
  if (o.items) {
    fill(o.items);
    sec.ready = Promise.resolve();
  } else {
    scroller.append(...skeletons(variant === 'wide' ? 5 : 9, variant));
    sec.ready = Promise.resolve()
      .then(o.loader)
      .then((r) => fill(Array.isArray(r) ? r : r?.items))
      .catch((e) => {
        console.warn(o.id, e);
        sec.remove();
      });
  }
  return sec;
}

export function grid(items, variant = 'poster') {
  return h('div', { class: `grid grid-${variant}` }, items.map((i) => card(i, variant)));
}

export function chips(options, value, onChange, { label, scroll = true } = {}) {
  const wrap = h('div', { class: scroll ? 'chips chips-scroller' : 'chips', role: 'group', 'aria-label': label || null, 'data-nav-group': '' });
  const render = (val) => {
    wrap.replaceChildren(
      ...options.map((o) =>
        h(
          'button',
          {
            class: 'chip' + (String(o.value) === String(val) ? ' active' : ''),
            'aria-pressed': String(String(o.value) === String(val)),
            onclick: (e) => {
              render(o.value);
              wrap.querySelector(`[data-v="${CSS.escape(String(o.value))}"]`)?.focus({ preventScroll: true });
              onChange(o.value, e);
            },
            'data-v': String(o.value),
          },
          o.logo ? img(o.logo, '', 'chip-logo') : null,
          o.label,
        ),
      ),
    );
  };
  render(value);
  wrap.set = render;
  return wrap;
}

export function button(label, { icon: ic, variant = 'secondary', onClick, href, attrs = {} } = {}) {
  const tag = href ? 'a' : 'button';
  return h(tag, { class: `btn btn-${variant}`, href: href || null, onclick: onClick || null, ...attrs }, ic ? icon(ic) : null, label ? h('span', null, label) : null);
}

export function listButton(item, { compact = false } = {}) {
  const b = h('button', { class: `btn btn-secondary${compact ? ' btn-icon' : ''}` });
  const render = () => {
    const inList = myList.has(item);
    b.replaceChildren(icon(inList ? 'check' : 'plus'), compact ? '' : h('span', null, inList ? 'Dans ma liste' : 'Ma liste'));
    b.setAttribute('aria-label', inList ? 'Retirer de ma liste' : 'Ajouter à ma liste');
    b.classList.toggle('on', inList);
  };
  b.addEventListener('click', () => {
    const added = myList.toggle(item);
    toast(added ? `« ${item.title} » ajouté à votre liste` : `Retiré de votre liste`);
    render();
  });
  render();
  return b;
}

export function emptyState(ic, title, text, ...actions) {
  return h('div', { class: 'empty' }, h('div', { class: 'empty-ico' }, icon(ic)), h('h2', null, title), text ? h('p', null, text) : null, actions.length ? h('div', { class: 'empty-actions' }, actions) : null);
}

export function pageHeader(title, subtitle, ...extra) {
  return h('header', { class: 'page-head' }, h('div', null, h('h1', null, title), subtitle ? h('p', { class: 'page-sub' }, subtitle) : null), extra.length ? h('div', { class: 'page-head-extra' }, extra) : null);
}

export function spinner() {
  return h('div', { class: 'spinner', role: 'status', 'aria-label': 'Chargement' });
}

/* ---------------- Toast ---------------- */
let toastTimer;
export function toast(msg, { action, onAction, ms = 3200 } = {}) {
  const root = document.getElementById('toast-root');
  const el = h(
    'div',
    { class: 'toast', role: 'status' },
    h('span', null, msg),
    action
      ? h(
          'button',
          {
            class: 'toast-action',
            tabindex: '-1',
            onclick: () => {
              onAction?.();
              el.remove();
            },
          },
          action,
        )
      : null,
  );
  root.replaceChildren(el);
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 300);
  }, ms);
}

/* ---------------- Modale ---------------- */
export function modal(content, { className = '', label = '', onClose } = {}) {
  const root = document.getElementById('modal-root');
  const prevFocus = document.activeElement;
  const closeBtn = h('button', { class: 'modal-close btn btn-icon btn-ghost', 'aria-label': 'Fermer', onclick: () => close() }, icon('x'));
  const box = h('div', { class: `modal-box ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': label || null }, closeBtn, content);
  const el = h('div', { class: 'modal' }, h('div', { class: 'modal-backdrop', onclick: () => close() }), box);
  root.append(el);
  document.getElementById('app').setAttribute('inert', '');
  requestAnimationFrame(() => {
    el.classList.add('open');
    focusFirst(box);
  });
  let closed = false;
  const close = pushOverlay(() => {
    if (closed) return;
    closed = true;
    el.classList.remove('open');
    setTimeout(() => el.remove(), 200);
    if (!root.querySelector('.modal.open')) document.getElementById('app').removeAttribute('inert');
    onClose?.();
    if (prevFocus?.isConnected) focusEl(prevFocus, { scroll: false });
  });
  return close;
}

export function trailerModal(video, title) {
  const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.key)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
  const frame = h('iframe', {
    src,
    title: `Bande-annonce — ${title}`,
    allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
    allowfullscreen: true,
    referrerpolicy: 'strict-origin-when-cross-origin',
  });
  modal(h('div', { class: 'trailer' }, frame), { className: 'modal-video', label: `Bande-annonce de ${title}` });
}

export function errorBox(err, retry) {
  const msg =
    err?.code === 'BAD_KEY'
      ? 'Votre clé TMDB est refusée. Vérifiez-la dans les réglages.'
      : err?.code === 'NO_KEY'
        ? 'Ajoutez une clé TMDB (gratuite) pour afficher le catalogue.'
        : !navigator.onLine
          ? 'Vous êtes hors ligne.'
          : err?.message || 'Une erreur est survenue.';
  return emptyState(
    navigator.onLine ? 'alert' : 'wifiOff',
    'Oups…',
    msg,
    err?.code === 'BAD_KEY' || err?.code === 'NO_KEY' ? button('Ouvrir les réglages', { href: '#/settings', variant: 'primary', icon: 'key' }) : null,
    retry ? button('Réessayer', { icon: 'refresh', onClick: retry }) : null,
  );
}

export function providerLogo(p, link) {
  const url = safeUrl(link);
  return h(
    url ? 'a' : 'div',
    { class: 'provider', href: url || null, target: url ? '_blank' : null, rel: url ? 'noopener noreferrer' : null, title: p.name, 'aria-label': p.name },
    img(p.logo, p.name),
    h('span', null, p.name),
  );
}
