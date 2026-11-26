import { h, icon, img } from '../dom.js';
import * as T from '../tmdb.js';
import { iaRow } from '../archive.js';
import { settings, progress, myList, history, favChannels, playlists } from '../store.js';
import { row, button, listButton, trailerModal, toast, hrefOf } from '../ui.js';
import { play } from '../player.js';

export default async function home(root) {
  const s = settings.get();
  const keyed = T.hasKey();
  const ready = [];
  const rows = h('div', { class: 'rows' });

  if (keyed) {
    const slot = h('div', { class: 'hero hero-skeleton', 'data-scroll-top': '' });
    root.append(slot);
    ready.push(
      Promise.all([T.list('/trending/all/week'), T.genreMap()])
        .then(([{ items }, gmap]) => {
          const picks = items.filter((i) => i.backdrop && i.overview).slice(0, 6);
          if (picks.length) slot.replaceWith(heroCarousel(picks, gmap));
          else slot.remove();
        })
        .catch((e) => {
          slot.replaceWith(welcome(e));
        }),
    );
  } else {
    root.append(welcome());
  }
  root.append(rows);

  const add = (sec) => {
    rows.append(sec);
    if (sec.ready) ready.push(sec.ready);
  };

  // Reprendre la lecture
  const cont = progress.recent(20);
  if (cont.length) add(row({ id: 'continue', title: 'Reprendre', items: cont, variant: 'wide' }));

  // Ma liste
  const list = myList.all();
  if (list.length) add(row({ id: 'mylist', title: 'Ma liste', items: list.slice(0, 20), more: list.length > 20 ? '#/list' : null }));

  // Chaînes favorites
  const fav = favChannels.all();
  if (fav.length) add(channelRow(fav));

  if (keyed) {
    const region = s.region;
    const regionName = T.REGIONS[region] || region;
    const disc = (type, params) => () => T.list(`/discover/${type}`, { watch_region: region, sort_by: 'popularity.desc', ...params }, type);
    add(row({ id: 'trending', title: 'Tendances de la semaine', loader: () => T.list('/trending/all/week') }));
    add(
      row({
        id: 'free-legal',
        title: `Gratuit et légal en ${regionName}`,
        subtitle: 'Sur les plateformes gratuites (replay, AVOD…)',
        loader: () => T.mixed(disc('movie', { with_watch_monetization_types: 'free|ads' })(), disc('tv', { with_watch_monetization_types: 'free|ads' })()),
      }),
    );
    add(row({ id: 'pop-movies', title: 'Films populaires', loader: () => T.list('/movie/popular', { region }, 'movie'), more: '#/movies' }));
    add(row({ id: 'pop-tv', title: 'Séries populaires', loader: () => T.list('/tv/popular', {}, 'tv'), more: '#/tv' }));

    // Une rangée par abonnement déclaré
    for (const p of s.providers.slice(0, 6)) {
      add(
        row({
          id: 'prov-' + p.id,
          title: `Sur ${p.name}`,
          loader: () => T.mixed(disc('movie', { with_watch_providers: p.id })(), disc('tv', { with_watch_providers: p.id })()),
          more: `#/movies?provider=${p.id}`,
        }),
      );
    }

    add(row({ id: 'now', title: 'Au cinéma en ce moment', loader: () => T.list('/movie/now_playing', { region }, 'movie') }));
    const recent = history.all();
    if (recent.length > 2) add(row({ id: 'recent', title: 'Consultés récemment', items: recent.slice(0, 20) }));
    add(row({ id: 'top-movies', title: 'Films incontournables', loader: () => T.list('/movie/top_rated', {}, 'movie') }));
    add(row({ id: 'top-tv', title: 'Séries cultes', loader: () => T.list('/tv/top_rated', {}, 'tv') }));
    add(row({ id: 'fr-cinema', title: 'Cinéma français', loader: disc('movie', { with_origin_country: 'FR', 'vote_count.gte': 50 }) }));
    add(row({ id: 'g-anim', title: 'Animation', loader: disc('movie', { with_genres: 16 }), more: '#/movies?genre=16' }));
    add(row({ id: 'g-comedy', title: 'Comédies', loader: disc('movie', { with_genres: 35 }), more: '#/movies?genre=35' }));
    add(row({ id: 'g-action', title: 'Action & aventure', loader: disc('movie', { with_genres: 28 }), more: '#/movies?genre=28' }));
    add(row({ id: 'g-sf', title: 'Science-fiction', loader: disc('movie', { with_genres: 878 }), more: '#/movies?genre=878' }));
    add(row({ id: 'g-crime', title: 'Séries policières', loader: disc('tv', { with_genres: 80 }), more: '#/tv?genre=80' }));
    add(row({ id: 'g-doc', title: 'Documentaires', loader: disc('movie', { with_genres: 99 }), more: '#/movies?genre=99' }));
  }

  add(row({ id: 'ia', title: 'Films libres — à regarder maintenant', subtitle: 'Domaine public · Internet Archive', loader: () => iaRow('popular', { rows: 24 }), more: '#/free' }));

  if (!playlists.all().length && !fav.length) rows.append(liveTeaser());

  return { ready: Promise.all(ready) };
}

function welcome(err) {
  const bad = err?.code === 'BAD_KEY';
  return h(
    'section',
    { class: 'welcome', 'data-scroll-top': '' },
    h('div', { class: 'welcome-glow' }),
    h(
      'div',
      { class: 'welcome-inner' },
      h('span', { class: 'eyebrow' }, icon('sparkle'), 'Bienvenue sur Filmo'),
      h('h1', null, 'Tous vos films et séries.', h('br'), h('span', { class: 'grad' }, 'Un seul catalogue, zéro pub.')),
      h(
        'p',
        null,
        bad
          ? 'Votre clé TMDB est refusée. Vérifiez-la dans les réglages pour afficher le catalogue complet.'
          : 'Pour afficher le catalogue complet (affiches, bandes-annonces, où regarder légalement), ajoutez une clé TMDB gratuite. En attendant, profitez des films libres et de la TV en direct.',
      ),
      h(
        'div',
        { class: 'hero-actions' },
        button('Configurer le catalogue', { href: '#/settings', variant: 'primary', icon: 'key', attrs: { 'data-autofocus': '' } }),
        button('Films libres', { href: '#/free', icon: 'free' }),
        button('TV en direct', { href: '#/live', icon: 'live' }),
      ),
    ),
  );
}

function heroCarousel(items, gmap) {
  let i = 0;
  let timer = null;
  const bg = h('div', { class: 'hero-bg' });
  const content = h('div', { class: 'hero-content' });
  const dots = h(
    'div',
    { class: 'hero-dots', 'aria-hidden': 'true' },
    items.map((_, n) => h('button', { class: 'hero-dot', tabindex: '-1', onclick: () => show(n, true) })),
  );
  const el = h('section', { class: 'hero', 'data-scroll-top': '', 'aria-roledescription': 'carrousel' }, bg, h('div', { class: 'hero-fade' }), content, dots);

  function show(n, user = false) {
    i = (n + items.length) % items.length;
    const it = items[i];
    const hadFocus = content.contains(document.activeElement);
    const focusIdx = hadFocus ? [...content.querySelectorAll('.btn')].indexOf(document.activeElement) : -1;
    const pic = img(it.backdropHd || it.backdrop, '', 'hero-img');
    if (pic) {
      pic.loading = 'eager';
      pic.fetchPriority = i === 0 ? 'high' : 'auto';
    }
    const layer = h('div', { class: 'hero-layer' }, pic);
    bg.append(layer);
    requestAnimationFrame(() => layer.classList.add('in'));
    setTimeout(() => {
      while (bg.children.length > 1) bg.firstChild.remove();
    }, 900);

    const genresTxt = (it.genreIds || []).slice(0, 3).map((g) => gmap[g]).filter(Boolean).join(', ');
    const title = h('h1', { class: 'hero-title' }, it.title);
    const trailerBtn = button('Bande-annonce', {
      icon: 'trailer',
      onClick: async () => {
        try {
          const d = await T.details(it.type, it.id);
          const v = T.pickTrailer(d.videos);
          if (v) trailerModal(v, it.title);
          else toast('Pas de bande-annonce disponible');
        } catch {
          toast('Bande-annonce indisponible');
        }
      },
    });
    content.replaceChildren(
      h(
        'div',
        { class: 'hero-text' },
        h('span', { class: 'eyebrow' }, it.type === 'tv' ? 'Série' : 'Film', ' · Tendance n°', String(i + 1)),
        title,
        h(
          'div',
          { class: 'meta' },
          it.year ? h('span', null, it.year) : null,
          it.rating ? h('span', { class: 'meta-rating' }, icon('star'), it.rating.toFixed(1)) : null,
          genresTxt ? h('span', null, genresTxt) : null,
        ),
        h('p', { class: 'hero-overview' }, it.overview),
        h(
          'div',
          { class: 'hero-actions' },
          button('Voir la fiche', { href: hrefOf(it), variant: 'primary', icon: 'info', attrs: { 'data-key': `hero:${it.type}:${it.id}` } }),
          trailerBtn,
          listButton(it, { compact: true }),
        ),
      ),
    );
    content.classList.remove('in');
    void content.offsetWidth;
    content.classList.add('in');
    [...dots.children].forEach((d, n) => d.classList.toggle('active', n === i));
    if (focusIdx >= 0) content.querySelectorAll('.btn')[focusIdx]?.focus({ preventScroll: true });

    // Logo-titre (si disponible)
    T.images(it.type, it.id)
      .then((imgs) => {
        const logo = T.pickLogo(imgs);
        if (logo && title.isConnected) {
          const l = h('img', { src: logo, alt: it.title, class: 'hero-logo' });
          l.onload = () => title.replaceChildren(l);
        }
      })
      .catch(() => {});
    if (user) restart();
  }
  function restart() {
    clearInterval(timer);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    timer = setInterval(() => {
      if (!el.isConnected) return clearInterval(timer);
      if (el.contains(document.activeElement) || document.hidden) return;
      if (el.getBoundingClientRect().bottom < 100) return;
      show(i + 1);
    }, 9000);
  }
  show(0);
  restart();
  return el;
}

function channelRow(chs) {
  return row({
    id: 'fav-channels',
    title: 'Mes chaînes',
    items: chs,
    variant: 'channel',
    render: (c) => channelTile(c, chs),
  });
}

export function channelTile(c, list) {
  const idx = list.indexOf(c);
  return h(
    'button',
    {
      class: 'card card-channel',
      'data-key': 'ch:' + c.url,
      'aria-label': c.name,
      onclick: () => play({ live: true, channels: list, index: idx, title: c.name }),
    },
    h('div', { class: 'card-media' }, h('div', { class: 'ch-fallback' }, c.name.slice(0, 2).toUpperCase()), img(c.logo, '', 'ch-logo')),
    h('div', { class: 'card-info' }, h('div', { class: 'card-title' }, c.name), c.group ? h('div', { class: 'card-sub' }, c.group) : null),
  );
}

function liveTeaser() {
  return h(
    'section',
    { class: 'teaser', 'data-nav-row': '' },
    h('div', { class: 'teaser-ico' }, icon('live')),
    h('div', { class: 'teaser-text' }, h('h2', null, 'La TV en direct, façon IPTV'), h('p', null, 'Ajoutez les chaînes gratuites de la TNT et du monde entier, ou votre propre playlist M3U.')),
    button('Ajouter des chaînes', { href: '#/live', variant: 'primary', icon: 'plus' }),
  );
}
