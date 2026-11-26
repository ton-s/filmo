import { h, icon, img, fmtRuntime, fmtDate } from '../dom.js';
import * as T from '../tmdb.js';
import { findMatch, item as iaItem } from '../archive.js';
import { settings, history } from '../store.js';
import { row, button, listButton, trailerModal, errorBox, chips, providerLogo, spinner, toast } from '../ui.js';
import { play } from '../player.js';

export default async function detail(root, [type, id]) {
  if (!T.hasKey()) {
    root.append(errorBox({ code: 'NO_KEY' }));
    return;
  }
  root.append(h('div', { class: 'detail-loading' }, spinner()));
  let d;
  try {
    d = await T.details(type, id);
  } catch (e) {
    root.replaceChildren(errorBox(e, () => location.reload()));
    return;
  }
  const it = T.norm(d, type);
  history.add(it);
  root.replaceChildren();

  const s = settings.get();
  const trailer = T.pickTrailer(d.videos);
  const logo = T.pickLogo(d.images);
  const cert = T.certification(d, type);
  const prov = T.providersFor(d);
  const mine = new Set(s.providers.map((p) => p.id));
  const genres = (d.genres || []).map((g) => g.name);

  const meta = [
    it.year,
    type === 'movie' ? fmtRuntime(d.runtime) : d.number_of_seasons ? `${d.number_of_seasons} saison${d.number_of_seasons > 1 ? 's' : ''}` : '',
    type === 'tv' && d.status === 'Ended' ? 'Terminée' : type === 'tv' && d.in_production ? 'En cours' : '',
  ].filter(Boolean);

  // Actions principales
  const actions = h('div', { class: 'hero-actions' });
  const watchFree = prov?.free?.[0];
  const watchSub = prov?.flatrate?.find((p) => mine.has(p.id));
  if (watchFree) actions.append(button(`Regarder gratuitement sur ${watchFree.name}`, { href: prov.link, variant: 'primary', icon: 'play', attrs: { target: '_blank', rel: 'noopener noreferrer', 'data-autofocus': '' } }));
  else if (watchSub) actions.append(button(`Regarder sur ${watchSub.name}`, { href: prov.link, variant: 'primary', icon: 'play', attrs: { target: '_blank', rel: 'noopener noreferrer', 'data-autofocus': '' } }));
  if (trailer) actions.append(button('Bande-annonce', { icon: 'trailer', variant: watchFree || watchSub ? 'secondary' : 'primary', onClick: () => trailerModal(trailer, it.title), attrs: watchFree || watchSub ? {} : { 'data-autofocus': '' } }));
  actions.append(listButton(it));

  const title = h('h1', { class: 'detail-title' }, it.title);
  if (logo) {
    const l = h('img', { src: logo, alt: it.title, class: 'detail-logo' });
    l.onload = () => title.replaceChildren(l);
  }

  const header = h(
    'section',
    { class: 'detail-hero', 'data-scroll-top': '' },
    h('div', { class: 'hero-bg' }, h('div', { class: 'hero-layer in' }, img(T.imgUrl(d.backdrop_path, 'w1280'), '', 'hero-img'))),
    h('div', { class: 'hero-fade' }),
    h(
      'div',
      { class: 'detail-head' },
      h('div', { class: 'detail-poster' }, img(T.imgUrl(d.poster_path, 'w500'), it.title)),
      h(
        'div',
        { class: 'detail-info' },
        h('span', { class: 'eyebrow' }, type === 'tv' ? 'Série' : 'Film'),
        title,
        d.tagline ? h('p', { class: 'tagline' }, d.tagline) : null,
        h(
          'div',
          { class: 'meta' },
          it.rating ? h('span', { class: 'meta-rating' }, icon('star'), it.rating.toFixed(1), h('small', null, ` (${it.votes.toLocaleString('fr-FR')})`)) : null,
          meta.map((m) => h('span', null, m)),
          cert ? h('span', { class: 'cert' }, cert) : null,
        ),
        genres.length ? h('div', { class: 'tags' }, genres.map((g) => h('span', { class: 'tag' }, g))) : null,
        h('p', { class: 'overview' }, d.overview || 'Aucun résumé disponible en français.'),
        actions,
      ),
    ),
  );
  root.append(header);

  const body = h('div', { class: 'detail-body' });
  root.append(body);

  // Où regarder
  body.append(whereToWatch(prov, mine, s.region));

  // Domaine public : lecture directe si le film est sur Internet Archive
  if (type === 'movie' && it.year && +it.year <= 1975) {
    findMatch([d.original_title, d.title], it.year)
      .then(async (m) => {
        if (!m || !actions.isConnected) return;
        const full = await iaItem(m.id);
        if (!full.src) return;
        const b = button('Lecture — domaine public', {
          icon: 'play',
          variant: 'primary',
          onClick: () => play({ src: full.src, title: it.title, subtitle: `${it.year} · Internet Archive`, item: { ...full, title: it.title, poster: it.poster || full.poster } }),
        });
        actions.prepend(b);
        actions.querySelectorAll('.btn-primary').forEach((x) => x !== b && x.classList.replace('btn-primary', 'btn-secondary'));
        toast('Ce film est dans le domaine public : lecture disponible !');
      })
      .catch(() => {});
  }

  // Infos clés
  const crew = d.credits?.crew || [];
  const directors = type === 'movie' ? crew.filter((c) => c.job === 'Director').map((c) => c.name) : (d.created_by || []).map((c) => c.name);
  const writers = crew.filter((c) => ['Screenplay', 'Writer', 'Novel'].includes(c.job)).map((c) => c.name).slice(0, 3);
  const facts = [
    directors.length ? [type === 'movie' ? 'Réalisation' : 'Création', directors.join(', ')] : null,
    writers.length && type === 'movie' ? ['Scénario', [...new Set(writers)].join(', ')] : null,
    type === 'movie' && d.release_date ? ['Sortie', fmtDate(d.release_date)] : null,
    type === 'tv' && d.first_air_date ? ['Première diffusion', fmtDate(d.first_air_date)] : null,
    type === 'tv' && d.networks?.length ? ['Chaîne', d.networks.map((n) => n.name).join(', ')] : null,
    d.original_title && d.original_title !== d.title ? ['Titre original', d.original_title] : d.original_name && d.original_name !== d.name ? ['Titre original', d.original_name] : null,
    d.production_countries?.length ? ['Pays', d.production_countries.map((c) => c.name).join(', ')] : null,
  ].filter(Boolean);
  if (facts.length) {
    body.append(h('section', { class: 'facts' }, facts.map(([k, v]) => h('div', { class: 'fact', tabindex: '0' }, h('dt', null, k), h('dd', null, v)))));
  }

  // Saisons & épisodes
  if (type === 'tv' && d.seasons?.length) body.append(seasonsBlock(d));

  // Casting
  const cast = (d.credits?.cast || []).slice(0, 20);
  if (cast.length) {
    body.append(
      row({
        id: 'cast',
        title: 'Distribution',
        items: cast,
        render: (c) =>
          h(
            'div',
            { class: 'person', tabindex: '0', 'data-key': 'p:' + c.id },
            h('div', { class: 'person-pic' }, img(T.imgUrl(c.profile_path, 'w185')) || icon('user')),
            h('div', { class: 'person-name' }, c.name),
            c.character ? h('div', { class: 'person-role' }, c.character) : null,
          ),
        variant: 'person',
      }),
    );
  }

  // Saga
  if (d.belongs_to_collection) {
    body.append(
      row({
        id: 'collection',
        title: d.belongs_to_collection.name,
        subtitle: 'La saga complète',
        loader: () =>
          T.collection(d.belongs_to_collection.id).then((c) =>
            (c.parts || [])
              .filter((p) => p.poster_path)
              .sort((a, b) => (a.release_date || '9').localeCompare(b.release_date || '9'))
              .map((p) => T.norm(p, 'movie')),
          ),
      }),
    );
  }

  // Recommandations
  const recs = (d.recommendations?.results?.length ? d.recommendations.results : d.similar?.results || []).filter((r) => r.poster_path).map((r) => T.norm(r, type));
  if (recs.length) body.append(row({ id: 'recs', title: 'Vous aimerez aussi', items: recs }));

  body.append(h('p', { class: 'attribution' }, 'Données : TMDB. Offres « où regarder » : JustWatch.'));
}

function whereToWatch(prov, mine, region) {
  const regionName = T.REGIONS[region] || region;
  const sec = h('section', { class: 'where', 'data-nav-row': '' }, h('h2', { class: 'section-title' }, `Où regarder légalement en ${regionName}`));
  if (!prov || (!prov.free.length && !prov.flatrate.length && !prov.rent.length && !prov.buy.length)) {
    sec.append(h('p', { class: 'muted' }, 'Aucune offre légale n’est référencée pour le moment dans votre pays.'));
    return sec;
  }
  const groups = [
    ['Gratuit', prov.free],
    ['Abonnement', prov.flatrate],
    ['Location', prov.rent],
    ['Achat', prov.buy],
  ].filter(([, l]) => l.length);
  const wrap = h('div', { class: 'where-groups' });
  for (const [label, list] of groups) {
    wrap.append(
      h(
        'div',
        { class: 'where-group' },
        h('h3', null, label),
        h(
          'div',
          { class: 'providers', 'data-nav-group': '' },
          list.map((p) => {
            const el = providerLogo(p, prov.link);
            if (mine.has(p.id)) {
              el.classList.add('mine');
              el.append(h('em', null, 'Abonné'));
            }
            return el;
          }),
        ),
      ),
    );
  }
  sec.append(wrap);
  return sec;
}

function seasonsBlock(d) {
  const seasons = [...d.seasons].filter((x) => x.episode_count > 0).sort((a, b) => (a.season_number || 999) - (b.season_number || 999));
  const firstReal = seasons.find((x) => x.season_number > 0) || seasons[0];
  const list = h('div', { class: 'episodes' });
  const sec = h(
    'section',
    { class: 'seasons' },
    h('h2', { class: 'section-title' }, 'Épisodes'),
    chips(
      seasons.map((x) => ({ value: x.season_number, label: x.season_number === 0 ? 'Épisodes spéciaux' : `Saison ${x.season_number}` })),
      firstReal.season_number,
      (n) => load(n),
      { label: 'Saisons' },
    ),
    list,
  );
  async function load(n) {
    list.replaceChildren(spinner());
    try {
      const sd = await T.season(d.id, n);
      list.replaceChildren(
        ...(sd.episodes || []).map((e) =>
          h(
            'article',
            { class: 'episode', tabindex: '0', 'data-key': `ep:${n}:${e.episode_number}` },
            h('div', { class: 'ep-still' }, img(T.imgUrl(e.still_path, 'w300')) || icon('tv'), h('span', { class: 'ep-num' }, String(e.episode_number))),
            h(
              'div',
              { class: 'ep-text' },
              h('h3', null, `${e.episode_number}. ${e.name || 'Épisode ' + e.episode_number}`),
              h('div', { class: 'ep-meta' }, [e.air_date ? fmtDate(e.air_date) : '', e.runtime ? fmtRuntime(e.runtime) : '', e.vote_average ? `★ ${e.vote_average.toFixed(1)}` : ''].filter(Boolean).join(' · ')),
              e.overview ? h('p', null, e.overview) : null,
            ),
          ),
        ),
      );
      if (!sd.episodes?.length) list.replaceChildren(h('p', { class: 'muted' }, 'Aucun épisode répertorié.'));
    } catch (e) {
      list.replaceChildren(h('p', { class: 'muted' }, 'Impossible de charger les épisodes.'));
    }
  }
  load(firstReal.season_number);
  return sec;
}
