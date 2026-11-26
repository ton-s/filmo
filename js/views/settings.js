import { h, icon, img } from '../dom.js';
import * as T from '../tmdb.js';
import { settings, playlists, exportAll, importAll, clearAll } from '../store.js';
import { PRESETS, saveFile, forget } from '../iptv.js';
import { pageHeader, button, chips, toast, spinner } from '../ui.js';
import { focusEl } from '../spatial.js';

export default async function settingsView(root, _p, query) {
  const s = settings.get();
  root.append(pageHeader('Réglages', 'Tout est enregistré uniquement sur cet appareil.'));
  const wrap = h('div', { class: 'settings' });
  root.append(wrap);

  wrap.append(tmdbSection(s));
  wrap.append(regionSection(s));
  wrap.append(providersSection());
  const iptv = iptvSection();
  wrap.append(iptv);
  wrap.append(displaySection(s));
  wrap.append(dataSection());
  wrap.append(aboutSection());

  if (query.get('s') === 'iptv') {
    requestAnimationFrame(() => {
      iptv.scrollIntoView({ block: 'start' });
      const f = iptv.querySelector('button, input');
      if (f && document.body.classList.contains('kbd')) focusEl(f, { scroll: false });
    });
  }
}

function section(id, ic, title, desc, ...content) {
  return h('section', { class: 'set-section', id: 'set-' + id, 'data-nav-row': '' }, h('div', { class: 'set-head' }, h('span', { class: 'set-ico' }, icon(ic)), h('div', null, h('h2', null, title), desc ? h('p', null, desc) : null)), h('div', { class: 'set-body' }, content));
}

function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, hint ? h('span', { class: 'field-hint' }, hint) : null);
}

/* ---------- Catalogue TMDB ---------- */
function tmdbSection(s) {
  const input = h('input', { type: 'text', class: 'input', value: s.tmdbKey, placeholder: 'Clé API v3 ou jeton de lecture v4', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Clé TMDB' });
  const status = h('div', { class: 'status' });
  const setStatus = (ok, text) => status.replaceChildren(h('span', { class: ok ? 'ok' : ok === false ? 'ko' : '' }, icon(ok ? 'check' : ok === false ? 'alert' : 'info'), text));
  if (s.tmdbKey) setStatus(true, 'Clé enregistrée.');
  else if (window.FILMO_CONFIG?.tmdbKey) setStatus(true, 'Clé fournie par la configuration du site.');
  const save = button('Enregistrer', {
    variant: 'primary',
    icon: 'check',
    onClick: async () => {
      const key = input.value.trim();
      if (!key) {
        settings.set({ tmdbKey: '' });
        setStatus(null, 'Clé supprimée.');
        return;
      }
      status.replaceChildren(spinner());
      try {
        const ok = await T.validateKey(key);
        if (ok) {
          settings.set({ tmdbKey: key });
          setStatus(true, 'Clé valide — le catalogue est prêt !');
          toast('Catalogue activé');
        } else setStatus(false, 'Clé refusée par TMDB. Vérifiez-la.');
      } catch {
        setStatus(false, 'TMDB injoignable (réseau). Réessayez.');
      }
    },
  });
  return section(
    'tmdb',
    'key',
    'Catalogue (TMDB)',
    'Filmo utilise la base de données TMDB pour les affiches, résumés, bandes-annonces et offres légales. La clé est gratuite.',
    h(
      'ol',
      { class: 'steps' },
      h('li', null, 'Créez un compte gratuit sur ', h('a', { href: 'https://www.themoviedb.org/signup', target: '_blank', rel: 'noopener' }, 'themoviedb.org'), '.'),
      h('li', null, 'Dans ', h('a', { href: 'https://www.themoviedb.org/settings/api', target: '_blank', rel: 'noopener' }, 'Paramètres → API'), ', demandez une clé (usage personnel).'),
      h('li', null, 'Copiez la « clé d’API » ou le « jeton d’accès en lecture » et collez-le ci-dessous.'),
    ),
    h('div', { class: 'field-row' }, field('Clé TMDB', input), save),
    status,
  );
}

/* ---------- Région ---------- */
function regionSection(s) {
  const opts = Object.entries(T.REGIONS).map(([value, label]) => ({ value, label }));
  const langs = [
    { value: 'fr-FR', label: 'Français (France)' },
    { value: 'fr-CA', label: 'Français (Canada)' },
    { value: 'en-US', label: 'English' },
  ];
  return section(
    'region',
    'globe',
    'Pays & langue',
    'Le pays détermine les plateformes et offres légales affichées.',
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Pays'), chips(opts, s.region, (v) => (settings.set({ region: v, providers: [] }), toast('Pays mis à jour — choisissez à nouveau vos abonnements')), { scroll: false })),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Langue des fiches'), chips(langs, s.lang, (v) => (settings.set({ lang: v }), toast('Langue mise à jour')), { scroll: false })),
  );
}

/* ---------- Abonnements ---------- */
function providersSection() {
  const body = h('div', { class: 'providers-pick', 'data-nav-group': '' });
  const sec = section('providers', 'tv', 'Mes abonnements', 'Sélectionnez vos plateformes : l’accueil affichera leurs catalogues et les fiches indiqueront où vous pouvez déjà regarder.', body);
  if (!T.hasKey()) {
    body.append(h('p', { class: 'muted' }, 'Ajoutez d’abord une clé TMDB.'));
    return sec;
  }
  body.append(spinner());
  T.watchProviders()
    .then((list) => {
      const render = () => {
        const mine = new Set(settings.get().providers.map((p) => p.id));
        body.replaceChildren(
          ...list.slice(0, 40).map((p) =>
            h(
              'button',
              {
                class: 'prov-toggle' + (mine.has(p.id) ? ' on' : ''),
                'aria-pressed': String(mine.has(p.id)),
                'data-key': 'prov:' + p.id,
                onclick: (e) => {
                  const cur = settings.get().providers;
                  const next = mine.has(p.id) ? cur.filter((x) => x.id !== p.id) : [...cur, { id: p.id, name: p.name, logo: p.logo }];
                  settings.set({ providers: next });
                  render();
                  body.querySelector(`[data-key="prov:${p.id}"]`)?.focus({ preventScroll: true });
                  e.preventDefault();
                },
              },
              img(p.logo, ''),
              h('span', null, p.name),
              h('i', { class: 'prov-check' }, icon('check')),
            ),
          ),
        );
      };
      render();
    })
    .catch(() => body.replaceChildren(h('p', { class: 'muted' }, 'Impossible de charger la liste des plateformes.')));
  return sec;
}

/* ---------- IPTV ---------- */
function iptvSection() {
  const listEl = h('div', { class: 'pl-list' });
  const renderList = () => {
    const all = playlists.all();
    listEl.replaceChildren(
      ...(all.length
        ? all.map((p) =>
            h(
              'div',
              { class: 'pl-item' },
              h('span', { class: 'pl-ico' }, icon(p.type === 'file' ? 'upload' : p.type === 'xtream' ? 'key' : 'live')),
              h('div', { class: 'pl-text' }, h('strong', null, p.name), h('small', null, p.type === 'file' ? 'Fichier importé' : p.type === 'xtream' ? `Xtream · ${p.server}` : p.url)),
              h(
                'button',
                {
                  class: 'btn btn-icon btn-ghost',
                  'aria-label': `Supprimer ${p.name}`,
                  onclick: () => {
                    if (!confirm(`Supprimer la playlist « ${p.name} » ?`)) return;
                    playlists.remove(p.id);
                    forget(p.id);
                    renderList();
                    toast('Playlist supprimée');
                  },
                },
                icon('trash'),
              ),
            ),
          )
        : [h('p', { class: 'muted' }, 'Aucune playlist.')]),
    );
  };
  renderList();

  // Formulaire d'ajout
  let mode = 'url';
  const name = h('input', { class: 'input', type: 'text', placeholder: 'Ma playlist', 'aria-label': 'Nom' });
  const url = h('input', { class: 'input', type: 'url', placeholder: 'https://…/playlist.m3u', 'aria-label': 'URL M3U', autocomplete: 'off' });
  const server = h('input', { class: 'input', type: 'url', placeholder: 'https://serveur:port', 'aria-label': 'Serveur', autocomplete: 'off' });
  const user = h('input', { class: 'input', type: 'text', placeholder: 'Identifiant', 'aria-label': 'Identifiant', autocomplete: 'off' });
  const pass = h('input', { class: 'input', type: 'password', placeholder: 'Mot de passe', 'aria-label': 'Mot de passe', autocomplete: 'off' });
  const file = h('input', { type: 'file', accept: '.m3u,.m3u8,audio/x-mpegurl,application/x-mpegurl,text/plain', class: 'file-input', 'aria-label': 'Fichier M3U' });

  const fields = h('div', { class: 'pl-fields' });
  const renderFields = () => {
    fields.replaceChildren(
      field('Nom', name),
      mode === 'url' ? field('Adresse de la playlist (M3U / M3U8)', url) : null,
      mode === 'xtream' ? h('div', { class: 'grid-3' }, field('Serveur', server), field('Identifiant', user), field('Mot de passe', pass)) : null,
      mode === 'file' ? field('Fichier .m3u', file, 'Le fichier est conservé sur cet appareil.') : null,
    );
  };
  renderFields();

  const add = button('Ajouter la playlist', {
    variant: 'primary',
    icon: 'plus',
    onClick: async () => {
      const n = name.value.trim() || (mode === 'file' ? file.files[0]?.name : '') || 'Ma playlist';
      try {
        if (mode === 'url') {
          const u = url.value.trim();
          if (!/^https?:\/\//i.test(u)) return toast('Adresse invalide');
          playlists.add({ name: n, type: 'url', url: u });
        } else if (mode === 'xtream') {
          if (!/^https?:\/\//i.test(server.value.trim()) || !user.value || !pass.value) return toast('Renseignez serveur, identifiant et mot de passe');
          playlists.add({ name: n, type: 'xtream', server: server.value.trim(), username: user.value.trim(), password: pass.value });
        } else {
          const f = file.files[0];
          if (!f) return toast('Choisissez un fichier');
          const text = await f.text();
          if (!/#EXTM3U|#EXTINF/i.test(text.slice(0, 5000))) return toast('Ce fichier n’est pas une playlist M3U');
          const p = playlists.add({ name: n, type: 'file' });
          await saveFile(p.id, text);
        }
        [name, url, server, user, pass].forEach((i) => (i.value = ''));
        file.value = '';
        renderList();
        toast('Playlist ajoutée — retrouvez-la dans « TV en direct »');
      } catch (e) {
        toast('Erreur : ' + e.message);
      }
    },
  });

  const presets = h(
    'div',
    { class: 'presets' },
    PRESETS.map((p) =>
      h(
        'button',
        {
          class: 'preset',
          onclick: () => {
            if (playlists.all().some((x) => x.url === p.url)) return toast('Déjà ajoutée');
            playlists.add({ name: p.name, type: p.type, url: p.url });
            renderList();
            toast(`« ${p.name} » ajoutée`);
          },
        },
        icon('plus'),
        h('span', null, h('strong', null, p.name), h('small', null, p.note)),
      ),
    ),
  );

  return section(
    'iptv',
    'live',
    'TV en direct (IPTV)',
    'Ajoutez des playlists M3U, un compte Xtream Codes ou un fichier. Seuls les contenus auxquels vous avez légalement accès doivent être ajoutés.',
    h('h3', { class: 'set-sub' }, 'Vos playlists'),
    listEl,
    h('h3', { class: 'set-sub' }, 'Ajout rapide'),
    presets,
    h('h3', { class: 'set-sub' }, 'Ajouter une playlist'),
    chips(
      [
        { value: 'url', label: 'URL M3U' },
        { value: 'xtream', label: 'Xtream Codes' },
        { value: 'file', label: 'Fichier' },
      ],
      mode,
      (v) => ((mode = v), renderFields()),
      { scroll: false },
    ),
    fields,
    add,
    h('p', { class: 'field-hint' }, 'Bon à savoir : les flux en http:// sont bloqués par les navigateurs lorsque l’application est servie en https://, et certains fournisseurs refusent le chargement depuis un site web (CORS). Dans ce cas, utilisez « Ouvrir dans VLC » depuis le lecteur.'),
  );
}

/* ---------- Affichage ---------- */
function displaySection(s) {
  return section(
    'display',
    'tv',
    'Affichage',
    'Le mode TV agrandit l’interface, affiche un contour de sélection bien visible et allège les animations.',
    h(
      'div',
      { class: 'field' },
      h('span', { class: 'field-label' }, 'Mode TV'),
      chips(
        [
          { value: 'auto', label: 'Automatique' },
          { value: 'on', label: 'Activé' },
          { value: 'off', label: 'Désactivé' },
        ],
        s.tvMode,
        (v) => settings.set({ tvMode: v }),
        { scroll: false },
      ),
    ),
  );
}

/* ---------- Données ---------- */
function dataSection() {
  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', class: 'file-input', hidden: true });
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0];
    if (!f) return;
    try {
      importAll(JSON.parse(await f.text()));
      toast('Données importées');
      setTimeout(() => location.reload(), 600);
    } catch (e) {
      toast('Import impossible : ' + e.message);
    }
  });
  return section(
    'data',
    'download',
    'Sauvegarde & synchronisation',
    'Exportez votre liste, votre progression, vos playlists et réglages, puis importez-les sur un autre appareil (TV, PC, mobile).',
    h(
      'div',
      { class: 'btn-row' },
      button('Exporter', {
        icon: 'download',
        onClick: () => {
          const blob = new Blob([JSON.stringify(exportAll(), null, 2)], { type: 'application/json' });
          const a = h('a', { href: URL.createObjectURL(blob), download: `filmo-sauvegarde-${new Date().toISOString().slice(0, 10)}.json` });
          document.body.append(a);
          a.click();
          setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 1000);
        },
      }),
      button('Importer', { icon: 'upload', onClick: () => fileIn.click() }),
      button('Tout effacer', {
        icon: 'trash',
        variant: 'danger',
        onClick: async () => {
          if (!confirm('Effacer toutes les données de Filmo sur cet appareil ?')) return;
          await clearAll();
          location.hash = '#/';
          location.reload();
        },
      }),
      fileIn,
    ),
    h('p', { class: 'field-hint' }, 'Le fichier exporté contient votre clé TMDB et vos identifiants IPTV : gardez-le pour vous.'),
  );
}

/* ---------- À propos ---------- */
function aboutSection() {
  return section(
    'about',
    'info',
    'À propos',
    null,
    h('p', null, h('strong', null, 'Filmo'), ' — catalogue de films et séries, TV en direct et films libres. Sans publicité, sans pistage, sans compte.'),
    h(
      'ul',
      { class: 'credits' },
      h('li', null, 'Ce produit utilise l’API TMDB mais n’est ni approuvé ni certifié par TMDB.'),
      h('li', null, 'Offres « où regarder » : données JustWatch via TMDB.'),
      h('li', null, 'Films libres : Internet Archive (archive.org).'),
      h('li', null, 'Chaînes gratuites : projet open source iptv-org.'),
      h('li', null, 'Lecture HLS : hls.js (licence Apache 2.0).'),
    ),
  );
}
