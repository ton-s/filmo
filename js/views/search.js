import { h, icon, debounce } from '../dom.js';
import * as T from '../tmdb.js';
import { searchFree } from '../archive.js';
import { searchLoaded } from '../iptv.js';
import { card, row, emptyState, spinner, errorBox } from '../ui.js';
import { channelTile } from './home.js';
import { replaceHash } from '../app.js';

const SUGGEST = ['Dune', 'Astérix', 'Breaking Bad', 'Intouchables', 'Lupin', 'Le Bureau des légendes', 'Nosferatu', 'Charlie Chaplin'];

export default async function search(root, _p, query) {
  const initial = query.get('q') || '';
  const input = h('input', {
    type: 'search',
    class: 'search-input',
    placeholder: 'Titre de film, série, chaîne…',
    'aria-label': 'Rechercher',
    autocomplete: 'off',
    enterkeyhint: 'search',
    value: initial,
  });
  const results = h('div', { class: 'search-results' });
  root.append(
    h('header', { class: 'page-head search-head' }, h('label', { class: 'search-box' }, icon('search'), input)),
    results,
  );

  let reqId = 0;
  async function run(q) {
    const my = ++reqId;
    q = q.trim();
    replaceHash(q ? `#/search?q=${encodeURIComponent(q)}` : '#/search');
    if (q.length < 2) {
      results.replaceChildren(suggestions());
      return;
    }
    results.replaceChildren(h('div', { class: 'center-pad' }, spinner()));
    const blocks = [];
    const tasks = [];

    if (T.hasKey()) {
      tasks.push(
        T.search(q)
          .then((r) => {
            const items = r.items.filter((i) => i.type === 'movie' || i.type === 'tv');
            if (items.length) blocks[0] = h('section', { class: 'search-block', 'data-nav-row': '' }, h('h2', { class: 'section-title' }, 'Films & séries'), h('div', { class: 'grid grid-poster' }, items.map((i) => card(i))));
          })
          .catch((e) => {
            blocks[0] = errorBox(e);
          }),
      );
    }
    const chans = searchLoaded(q, 24);
    if (chans.length) blocks[1] = row({ id: 'search-ch', title: 'Chaînes', items: chans, variant: 'channel', render: (c) => channelTile(c, chans) });
    tasks.push(
      searchFree(q, { rows: 24 })
        .then((r) => {
          if (r.items.length) blocks[2] = row({ id: 'search-ia', title: 'Films libres (domaine public)', items: r.items });
        })
        .catch(() => {}),
    );
    await Promise.all(tasks);
    if (my !== reqId) return;
    const out = blocks.filter(Boolean);
    results.replaceChildren(...(out.length ? out : [emptyState('search', 'Aucun résultat', `Rien trouvé pour « ${q} ». Vérifiez l’orthographe ou essayez un autre titre.`)]));
  }

  function suggestions() {
    return h(
      'div',
      { class: 'suggest' },
      h('h2', { class: 'section-title' }, 'Idées de recherche'),
      h(
        'div',
        { class: 'chips', 'data-nav-group': '' },
        SUGGEST.map((sg) =>
          h(
            'button',
            {
              class: 'chip',
              onclick: () => {
                input.value = sg;
                run(sg);
              },
            },
            sg,
          ),
        ),
      ),
      !T.hasKey() ? h('p', { class: 'muted' }, 'Astuce : ajoutez une clé TMDB dans les réglages pour chercher dans tout le catalogue.') : null,
    );
  }

  const deb = debounce((v) => run(v), 400);
  input.addEventListener('input', () => deb(input.value));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      run(input.value);
      input.blur?.();
    }
  });

  const ready = run(initial);
  // Sur ordinateur/mobile on place le curseur directement ; sur TV, le clavier
  // virtuel ne s'ouvre qu'à la demande (OK sur le champ).
  if (!document.body.classList.contains('kbd')) setTimeout(() => input.focus({ preventScroll: true }), 50);
  else input.setAttribute('data-autofocus', '');
  return { ready };
}
