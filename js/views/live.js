import { h, icon, debounce } from '../dom.js';
import { playlists, favChannels, on } from '../store.js';
import { load, PRESETS, PlaylistError } from '../iptv.js';
import { pageHeader, emptyState, button, chips, spinner, toast } from '../ui.js';
import { channelTile } from './home.js';
import { replaceHash } from '../app.js';

const PAGE = 120;

export default async function live(root, _p, query) {
  const lists = playlists.all();
  root.append(pageHeader('TV en direct', 'Vos chaînes, façon IPTV. Flèches haut/bas pour zapper pendant la lecture.', button('Gérer les playlists', { href: '#/settings?s=iptv', icon: 'settings', variant: 'ghost' })));

  if (!lists.length) {
    root.append(
      emptyState(
        'live',
        'Aucune playlist pour l’instant',
        'Ajoutez les chaînes gratuites en un clic, ou votre propre playlist M3U / Xtream depuis les réglages.',
        ...PRESETS.map((p, i) =>
          button(p.name, {
            icon: 'plus',
            variant: i === 0 ? 'primary' : 'secondary',
            attrs: i === 0 ? { 'data-autofocus': '' } : {},
            onClick: () => {
              playlists.add({ name: p.name, type: p.type, url: p.url });
              toast(`« ${p.name} » ajoutée`);
              location.reload();
            },
          }),
        ),
        button('Ajouter ma playlist', { href: '#/settings?s=iptv', icon: 'upload' }),
      ),
    );
    return;
  }

  let plId = query.get('pl') || lists[0].id;
  if (!lists.some((p) => p.id === plId)) plId = lists[0].id;
  let group = query.get('g') || '';
  let filter = '';

  const plChips = lists.length > 1 ? chips(lists.map((p) => ({ value: p.id, label: p.name })), plId, (v) => ((plId = v), (group = ''), sync(), open())) : null;
  const searchInput = h('input', { type: 'search', class: 'search-input small', placeholder: 'Filtrer les chaînes…', 'aria-label': 'Filtrer les chaînes', autocomplete: 'off' });
  const groupsEl = h('div', { class: 'live-groups', 'data-nav-group': '' });
  const gridEl = h('div', { class: 'grid grid-channel', 'data-nav-row': '' });
  const moreEl = h('div', { class: 'load-more' });
  const countEl = h('span', { class: 'muted small' });

  if (plChips) root.append(h('div', { class: 'filters' }, plChips));
  root.append(
    h(
      'div',
      { class: 'live-layout' },
      h('aside', { class: 'live-side' }, h('label', { class: 'search-box small' }, icon('search'), searchInput), groupsEl),
      h('div', { class: 'live-main' }, h('div', { class: 'live-main-head' }, h('h2', { class: 'section-title live-group-title' }), countEl), gridEl, moreEl),
    ),
  );

  let data = null;
  let shown = 0;
  let currentList = [];

  function sync() {
    const q = new URLSearchParams();
    if (plId !== lists[0].id) q.set('pl', plId);
    if (group) q.set('g', group);
    replaceHash('#/live' + (q.toString() ? '?' + q : ''));
  }

  async function open(force = false) {
    gridEl.replaceChildren(h('div', { class: 'center-pad' }, spinner()));
    groupsEl.replaceChildren();
    moreEl.replaceChildren();
    try {
      data = await load(lists.find((p) => p.id === plId), { force });
    } catch (e) {
      gridEl.replaceChildren(
        emptyState(
          'alert',
          'Playlist indisponible',
          e instanceof PlaylistError ? e.message : 'Erreur de chargement.',
          button('Réessayer', { icon: 'refresh', onClick: () => open(true) }),
          button('Réglages IPTV', { href: '#/settings?s=iptv', icon: 'settings' }),
        ),
      );
      return;
    }
    renderGroups();
    renderGrid();
  }

  function renderGroups() {
    const favs = favChannels.all();
    const entries = [['', `Toutes (${data.channels.length})`]];
    if (favs.length) entries.unshift(['__fav', `★ Favoris (${favs.length})`]);
    for (const [g, chs] of data.groups) entries.push([g, `${g} (${chs.length})`]);
    if (group && !entries.some(([g]) => g === group)) group = '';
    groupsEl.replaceChildren(
      ...entries.map(([g, label]) =>
        h(
          'button',
          {
            class: 'group-item' + (g === group ? ' active' : ''),
            'aria-pressed': String(g === group),
            onclick: () => {
              group = g;
              sync();
              groupsEl.querySelectorAll('.group-item').forEach((b) => {
                b.classList.toggle('active', b.dataset.g === g);
                b.setAttribute('aria-pressed', String(b.dataset.g === g));
              });
              renderGrid();
            },
            'data-g': g,
          },
          label,
        ),
      ),
    );
  }

  function currentChannels() {
    let list = group === '__fav' ? favChannels.all() : group ? data.groups.get(group) || [] : data.channels;
    if (filter) {
      const f = filter.toLowerCase();
      list = list.filter((c) => c.name.toLowerCase().includes(f));
    }
    return list;
  }

  function renderGrid() {
    currentList = currentChannels();
    shown = 0;
    gridEl.replaceChildren();
    root.querySelector('.live-group-title').textContent = group === '__fav' ? 'Favoris' : group || 'Toutes les chaînes';
    countEl.textContent = `${currentList.length} chaîne${currentList.length > 1 ? 's' : ''}`;
    if (!currentList.length) {
      gridEl.append(emptyState('search', 'Aucune chaîne', filter ? 'Aucune chaîne ne correspond à ce filtre.' : 'Ce groupe est vide.'));
      moreEl.replaceChildren();
      return;
    }
    more();
  }

  function more() {
    const slice = currentList.slice(shown, shown + PAGE);
    gridEl.append(...slice.map((c) => channelTile(c, currentList)));
    shown += slice.length;
    moreEl.replaceChildren();
    if (shown < currentList.length) {
      moreEl.append(
        button(`Afficher plus (${currentList.length - shown} restantes)`, {
          icon: 'plus',
          onClick: () => {
            const first = shown;
            more();
            gridEl.children[first]?.focus();
          },
        }),
      );
    }
  }

  searchInput.addEventListener(
    'input',
    debounce(() => {
      filter = searchInput.value.trim();
      if (data) renderGrid();
    }, 250),
  );

  const off = on('favch', () => data && renderGroups());
  const ready = open();
  return { ready, cleanup: off };
}
