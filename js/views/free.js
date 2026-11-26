import { h, icon, debounce } from '../dom.js';
import { IA_ROWS, iaRow, searchFree } from '../archive.js';
import { row, pageHeader, grid, spinner, emptyState } from '../ui.js';

export default async function free(root) {
  const input = h('input', { type: 'search', class: 'search-input small', placeholder: 'Chercher un film libre…', 'aria-label': 'Chercher un film libre', autocomplete: 'off' });
  root.append(
    pageHeader(
      'Films libres',
      'Des milliers de classiques du domaine public, lisibles immédiatement et sans publicité, grâce à Internet Archive.',
      h('label', { class: 'search-box small' }, icon('search'), input),
    ),
  );
  const results = h('div');
  const rows = h('div', { class: 'rows' });
  root.append(results, rows);
  const ready = [];
  for (const def of IA_ROWS) {
    const sec = row({ id: 'ia-' + def.id, title: def.title, loader: () => iaRow(def.id, { rows: 30 }) });
    rows.append(sec);
    ready.push(sec.ready);
  }

  let req = 0;
  input.addEventListener(
    'input',
    debounce(async () => {
      const q = input.value.trim();
      const my = ++req;
      if (q.length < 2) {
        results.replaceChildren();
        rows.hidden = false;
        return;
      }
      rows.hidden = true;
      results.replaceChildren(h('div', { class: 'center-pad' }, spinner()));
      try {
        const r = await searchFree(q, { rows: 48 });
        if (my !== req) return;
        results.replaceChildren(r.items.length ? h('section', { 'data-nav-row': '' }, h('h2', { class: 'section-title' }, `${r.total} résultat${r.total > 1 ? 's' : ''}`), grid(r.items)) : emptyState('search', 'Aucun film libre trouvé', 'Essayez un titre en anglais : la plupart des films du domaine public sont référencés sous leur titre original.'));
      } catch (e) {
        if (my === req) results.replaceChildren(emptyState('alert', 'Internet Archive ne répond pas', e.message));
      }
    }, 400),
  );

  return { ready: Promise.all(ready) };
}
