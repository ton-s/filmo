import { h } from '../dom.js';
import * as T from '../tmdb.js';
import { settings } from '../store.js';
import { card, chips, pageHeader, skeletons, errorBox, button, emptyState } from '../ui.js';
import { replaceHash } from '../app.js';

const SORTS = {
  movie: [
    { value: 'popular', label: 'Populaires' },
    { value: 'top', label: 'Mieux notés' },
    { value: 'new', label: 'Nouveautés' },
    { value: 'cinema', label: 'Au cinéma' },
    { value: 'upcoming', label: 'Prochainement' },
  ],
  tv: [
    { value: 'popular', label: 'Populaires' },
    { value: 'top', label: 'Mieux notées' },
    { value: 'new', label: 'Nouveautés' },
    { value: 'airing', label: 'En diffusion' },
  ],
};

function paramsFor(type, sort) {
  const region = settings.get().region;
  const t = T.today();
  const p = { sort_by: 'popularity.desc' };
  if (sort === 'top') Object.assign(p, { sort_by: 'vote_average.desc', 'vote_count.gte': type === 'movie' ? 800 : 300 });
  if (sort === 'new') {
    if (type === 'movie') Object.assign(p, { sort_by: 'primary_release_date.desc', 'primary_release_date.lte': t, 'vote_count.gte': 25 });
    else Object.assign(p, { sort_by: 'first_air_date.desc', 'first_air_date.lte': t, 'vote_count.gte': 15 });
  }
  if (sort === 'cinema') Object.assign(p, { region, with_release_type: '2|3', 'release_date.gte': T.daysFromNow(-42), 'release_date.lte': t });
  if (sort === 'upcoming') Object.assign(p, { region, with_release_type: '2|3', 'release_date.gte': T.daysFromNow(1), 'release_date.lte': T.daysFromNow(120) });
  if (sort === 'airing') Object.assign(p, { 'air_date.gte': T.daysFromNow(-7), 'air_date.lte': T.daysFromNow(7) });
  return p;
}

export default function browse(type) {
  return async function (root, _params, query) {
    const s = settings.get();
    const state = {
      sort: query.get('sort') || 'popular',
      genre: query.get('genre') || '',
      provider: query.get('provider') || '',
    };
    const title = type === 'movie' ? 'Films' : 'Séries';
    root.append(pageHeader(title, type === 'movie' ? 'Explorez le cinéma par genre, plateforme ou nouveautés.' : 'Toutes les séries, des classiques aux nouveautés.'));

    if (!T.hasKey()) {
      root.append(errorBox({ code: 'NO_KEY' }));
      return;
    }

    const filters = h('div', { class: 'filters' });
    root.append(filters);
    const gridEl = h('div', { class: 'grid grid-poster', 'data-nav-row': '' });
    const moreWrap = h('div', { class: 'load-more' });
    root.append(gridEl, moreWrap);

    const sync = () => {
      const q = new URLSearchParams();
      if (state.sort !== 'popular') q.set('sort', state.sort);
      if (state.genre) q.set('genre', state.genre);
      if (state.provider) q.set('provider', state.provider);
      const qs = q.toString();
      replaceHash(`#/${type === 'movie' ? 'movies' : 'tv'}${qs ? '?' + qs : ''}`);
    };

    filters.append(chips(SORTS[type], state.sort, (v) => ((state.sort = v), sync(), reload()), { label: 'Tri' }));

    T.genres(type)
      .then((gs) => {
        filters.append(
          chips([{ value: '', label: 'Tous les genres' }, ...gs.map((g) => ({ value: g.id, label: g.name }))], state.genre, (v) => ((state.genre = v), sync(), reload()), { label: 'Genres' }),
        );
      })
      .catch(() => {});

    const provOpts = [{ value: '', label: 'Toutes les plateformes' }, { value: 'free', label: 'Gratuit' }, ...s.providers.map((p) => ({ value: p.id, label: p.name, logo: p.logo }))];
    if (state.provider && !provOpts.some((o) => String(o.value) === state.provider)) {
      provOpts.push({ value: state.provider, label: 'Plateforme sélectionnée' });
    }
    filters.append(chips(provOpts, state.provider, (v) => ((state.provider = v), sync(), reload()), { label: 'Plateformes' }));

    let page = 1;
    let total = 1;
    let reqId = 0;

    async function fetchPage(p) {
      const params = { ...paramsFor(type, state.sort), page: p };
      if (state.genre) params.with_genres = state.genre;
      if (state.provider === 'free') Object.assign(params, { with_watch_monetization_types: 'free|ads', watch_region: s.region });
      else if (state.provider) Object.assign(params, { with_watch_providers: state.provider, watch_region: s.region, with_watch_monetization_types: 'flatrate|free|ads' });
      return T.list(`/discover/${type}`, params, type);
    }

    async function reload() {
      const my = ++reqId;
      page = 1;
      gridEl.replaceChildren(...skeletons(18));
      moreWrap.replaceChildren();
      try {
        const r = await fetchPage(1);
        if (my !== reqId) return;
        total = r.totalPages;
        gridEl.replaceChildren(...r.items.map((i) => card(i)));
        if (!r.items.length) gridEl.replaceChildren(emptyState('search', 'Aucun résultat', 'Essayez une autre combinaison de filtres.'));
        renderMore();
      } catch (e) {
        if (my === reqId) gridEl.replaceChildren(errorBox(e, reload));
      }
    }

    function renderMore() {
      moreWrap.replaceChildren();
      if (page >= total) return;
      const b = button('Afficher plus', {
        icon: 'plus',
        onClick: async () => {
          b.disabled = true;
          const my = reqId;
          try {
            const r = await fetchPage(page + 1);
            if (my !== reqId) return;
            page++;
            const firstNew = r.items[0];
            gridEl.append(...r.items.map((i) => card(i)));
            renderMore();
            if (firstNew && document.body.classList.contains('kbd')) {
              gridEl.querySelector(`[data-key="${firstNew.type}:${firstNew.id}"]`)?.focus();
            }
          } catch {
            b.disabled = false;
          }
        },
      });
      moreWrap.append(b);
    }

    const ready = reload();
    return { ready };
  };
}
