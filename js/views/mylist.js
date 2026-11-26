import { h } from '../dom.js';
import { myList, history, progress } from '../store.js';
import { pageHeader, chips, grid, emptyState, button, row } from '../ui.js';

export default async function mylist(root) {
  const all = myList.all();
  root.append(pageHeader('Ma liste', 'Vos films et séries à voir, enregistrés sur cet appareil.'));
  if (!all.length) {
    root.append(emptyState('bookmark', 'Votre liste est vide', 'Ajoutez des films et des séries avec le bouton « Ma liste » pour les retrouver ici.', button('Explorer le catalogue', { href: '#/', variant: 'primary', icon: 'home' })));
  } else {
    let filter = 'all';
    const counts = { movie: 0, tv: 0, ia: 0 };
    all.forEach((i) => (counts[i.type] = (counts[i.type] || 0) + 1));
    const opts = [{ value: 'all', label: `Tout (${all.length})` }];
    if (counts.movie) opts.push({ value: 'movie', label: `Films (${counts.movie})` });
    if (counts.tv) opts.push({ value: 'tv', label: `Séries (${counts.tv})` });
    if (counts.ia) opts.push({ value: 'ia', label: `Films libres (${counts.ia})` });
    const wrap = h('div', { 'data-nav-row': '' });
    const render = () => wrap.replaceChildren(grid(filter === 'all' ? all : all.filter((i) => i.type === filter)));
    if (opts.length > 2) root.append(h('div', { class: 'filters' }, chips(opts, filter, (v) => ((filter = v), render()))));
    root.append(wrap);
    render();
  }
  const cont = progress.recent(30);
  if (cont.length) root.append(row({ id: 'list-continue', title: 'En cours de visionnage', items: cont, variant: 'wide' }));
  const hist = history.all();
  if (hist.length) root.append(row({ id: 'list-history', title: 'Historique', items: hist }));
}
