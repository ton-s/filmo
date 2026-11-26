import { h, icon, img, fmtRuntime, fmtTime, safeUrl } from '../dom.js';
import { item as iaItem, searchIA } from '../archive.js';
import { progress, history, keyOf } from '../store.js';
import { row, button, listButton, errorBox, spinner } from '../ui.js';
import { play } from '../player.js';

export default async function freeDetail(root, [id]) {
  root.append(h('div', { class: 'detail-loading' }, spinner()));
  let it;
  try {
    it = await iaItem(id);
  } catch (e) {
    root.replaceChildren(errorBox(e, () => location.reload()));
    return;
  }
  history.add(it);
  root.replaceChildren();

  const p = progress.get(keyOf(it));
  const resume = p && p.t > 30 && (!p.d || p.t < p.d - 60);
  const actions = h('div', { class: 'hero-actions' });
  if (it.src) {
    actions.append(
      button(resume ? `Reprendre (${fmtTime(p.t)})` : 'Lecture', {
        icon: 'play',
        variant: 'primary',
        attrs: { 'data-autofocus': '' },
        onClick: () => play({ src: it.src, title: it.title, subtitle: [it.year, 'Domaine public'].filter(Boolean).join(' · '), item: it }),
      }),
    );
  }
  actions.append(listButton(it));
  const page = safeUrl(it.page);
  if (page) actions.append(button('Sur Internet Archive', { icon: 'external', href: page, variant: 'ghost', attrs: { target: '_blank', rel: 'noopener noreferrer' } }));

  const meta = [it.year, fmtRuntime(it.runtime), it.language].filter(Boolean);
  root.append(
    h(
      'section',
      { class: 'detail-hero free', 'data-scroll-top': '' },
      h('div', { class: 'hero-bg blur' }, h('div', { class: 'hero-layer in' }, img(it.poster, '', 'hero-img'))),
      h('div', { class: 'hero-fade' }),
      h(
        'div',
        { class: 'detail-head' },
        h('div', { class: 'detail-poster' }, img(it.poster, it.title)),
        h(
          'div',
          { class: 'detail-info' },
          h('span', { class: 'eyebrow' }, icon('free'), 'Film libre · Domaine public'),
          h('h1', { class: 'detail-title' }, it.title),
          h('div', { class: 'meta' }, meta.map((m) => h('span', null, m))),
          it.creator ? h('p', { class: 'muted' }, it.creator) : null,
          it.subjects.length ? h('div', { class: 'tags' }, it.subjects.map((s) => h('span', { class: 'tag' }, s))) : null,
          h('p', { class: 'overview clamp' }, it.description || 'Aucune description.'),
          !it.src ? h('p', { class: 'muted' }, 'Aucune vidéo lisible dans le navigateur pour ce titre.') : null,
          resume ? h('div', { class: 'resume-bar' }, h('span', { style: { width: Math.round((p.t / p.d) * 100) + '%' } })) : null,
          actions,
        ),
      ),
    ),
  );

  const col = it.collection.find((c) => c !== 'feature_films' && !/^(fav-|movies$|opensource)/.test(c)) || 'feature_films';
  const body = h('div', { class: 'detail-body' });
  root.append(body);
  body.append(
    row({
      id: 'ia-more',
      title: 'Dans la même collection',
      loader: () => searchIA(`collection:(${col}) AND mediatype:(movies)`, { rows: 24 }).then((r) => r.items.filter((x) => x.id !== it.id)),
    }),
  );
  body.append(h('p', { class: 'attribution' }, 'Source : Internet Archive (archive.org). Œuvres du domaine public ou sous licence libre.'));
}
