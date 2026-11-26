// Internet Archive — films du domaine public, libres et lisibles directement.
import { stripHtml } from './dom.js';

const ADV = 'https://archive.org/advancedsearch.php';
const BASE = 'collection:(feature_films) AND mediatype:(movies)';

export const IA_ROWS = [
  { id: 'popular', title: 'Les plus regardés', q: BASE, sort: 'downloads desc' },
  { id: 'fr', title: 'En français', q: `${BASE} AND language:(French OR fre OR fra OR Français)`, sort: 'downloads desc' },
  { id: 'noir', title: 'Film noir', q: 'collection:(Film_Noir) AND mediatype:(movies)', sort: 'downloads desc' },
  { id: 'scifi', title: 'Science-fiction & épouvante', q: 'collection:(SciFi_Horror) AND mediatype:(movies)', sort: 'downloads desc' },
  { id: 'silent', title: 'Cinéma muet', q: 'collection:(silent_films) AND mediatype:(movies)', sort: 'downloads desc' },
  { id: 'cartoons', title: 'Dessins animés classiques', q: 'collection:(classic_cartoons) AND mediatype:(movies)', sort: 'downloads desc' },
  { id: 'classic-tv', title: 'Séries TV d’époque', q: 'collection:(classic_tv) AND mediatype:(movies)', sort: 'downloads desc' },
  { id: 'recent', title: 'Ajoutés récemment', q: BASE, sort: 'addeddate desc' },
];

export const thumb = (id) => `https://archive.org/services/img/${encodeURIComponent(id)}`;

const memo = new Map();
function cached(key, fn) {
  if (!memo.has(key)) {
    const p = fn();
    memo.set(key, p);
    p.catch(() => memo.delete(key));
  }
  return memo.get(key);
}

function first(v) {
  return Array.isArray(v) ? v[0] : v;
}

export function normIA(doc) {
  const year = String(first(doc.year) || first(doc.date) || '').slice(0, 4);
  return {
    type: 'ia',
    id: doc.identifier,
    title: stripHtml(first(doc.title) || doc.identifier),
    poster: thumb(doc.identifier),
    backdrop: thumb(doc.identifier),
    year: /^\d{4}$/.test(year) ? year : '',
    sub: 'Domaine public',
  };
}

export function searchIA(q, { rows = 36, page = 1, sort = 'downloads desc' } = {}) {
  const u = new URL(ADV);
  u.searchParams.set('q', q);
  ['identifier', 'title', 'year', 'date', 'downloads'].forEach((f) => u.searchParams.append('fl[]', f));
  if (sort) u.searchParams.append('sort[]', sort);
  u.searchParams.set('rows', rows);
  u.searchParams.set('page', page);
  u.searchParams.set('output', 'json');
  return cached(u.href, async () => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(`Internet Archive indisponible (${r.status})`);
    const d = await r.json();
    return {
      total: d.response?.numFound || 0,
      items: (d.response?.docs || []).map(normIA),
    };
  });
}

export function iaRow(id, opts) {
  const def = IA_ROWS.find((r) => r.id === id);
  return searchIA(def.q, { sort: def.sort, ...opts });
}

export function searchFree(text, opts) {
  const clean = text.replace(/[\\():"^~*?[\]{}!+\-&|/]/g, ' ').trim();
  if (!clean) return Promise.resolve({ total: 0, items: [] });
  return searchIA(`(title:(${clean})) AND mediatype:(movies) AND collection:(feature_films OR Film_Noir OR SciFi_Horror OR silent_films OR classic_cartoons OR classic_tv)`, opts);
}

/** Recherche un film du domaine public correspondant à une fiche TMDB. */
export async function findMatch(titles, year) {
  const ts = [...new Set(titles.filter(Boolean))];
  for (const t of ts) {
    const clean = t.replace(/[\\():"^~*?[\]{}!+\-&|/]/g, ' ').trim();
    if (!clean) continue;
    const yq = year ? ` AND year:[${+year - 1} TO ${+year + 1}]` : '';
    try {
      const r = await searchIA(`title:("${clean}") AND ${BASE}${yq}`, { rows: 3 });
      if (r.items.length) return r.items[0];
    } catch {
      /* ignore */
    }
  }
  return null;
}

const FORMAT_RANK = ['h.264 HD', 'h.264', 'h.264 IA', 'MPEG4', 'Matroska', '512Kb MPEG4', 'Ogg Video', 'WebM'];

export function item(id) {
  return cached('meta:' + id, async () => {
    const r = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}`);
    if (!r.ok) throw new Error('Film introuvable');
    const d = await r.json();
    if (!d || !d.metadata) throw new Error('Film introuvable');
    const m = d.metadata;
    const files = (d.files || []).filter((f) => /\.(mp4|m4v|webm|ogv)$/i.test(f.name));
    const rank = (f) => {
      const i = FORMAT_RANK.indexOf(f.format);
      return (i < 0 ? 50 : i) + (/\.(mp4|m4v)$/i.test(f.name) ? 0 : 5);
    };
    files.sort((a, b) => rank(a) - rank(b) || (+b.size || 0) - (+a.size || 0));
    // Ignore les échantillons/bandes-annonces si un fichier plus long existe
    const main = files.find((f) => !/(sample|trailer|preview)/i.test(f.name)) || files[0];
    const enc = (name) => name.split('/').map(encodeURIComponent).join('/');
    const runtime = parseRuntime(first(m.runtime)) || (main?.length ? Math.round(parseFloat(main.length) / 60) : 0);
    return {
      ...normIA(m),
      description: stripHtml(m.description),
      creator: stripHtml(first(m.creator) || ''),
      language: langName(stripHtml(first(m.language) || '')),
      subjects: [].concat(m.subject || []).slice(0, 6).map(stripHtml),
      runtime,
      collection: [].concat(m.collection || []),
      src: main ? `https://archive.org/download/${encodeURIComponent(id)}/${enc(main.name)}` : '',
      page: `https://archive.org/details/${encodeURIComponent(id)}`,
    };
  });
}

function parseRuntime(s) {
  if (!s) return 0;
  s = String(s);
  const hms = s.match(/^(\d+):(\d{1,2}):(\d{1,2})$/);
  if (hms) return +hms[1] * 60 + +hms[2];
  const ms = s.match(/^(\d+):(\d{1,2})$/);
  if (ms) return +ms[1];
  const n = s.match(/(\d+)\s*(min|m)/i);
  return n ? +n[1] : 0;
}

const LANGS = { english: 'Anglais', eng: 'Anglais', en: 'Anglais', french: 'Français', fre: 'Français', fra: 'Français', fr: 'Français', german: 'Allemand', ger: 'Allemand', deu: 'Allemand', italian: 'Italien', ita: 'Italien', spanish: 'Espagnol', spa: 'Espagnol', japanese: 'Japonais', jpn: 'Japonais', russian: 'Russe', rus: 'Russe', silent: 'Muet' };
function langName(l) {
  return LANGS[l.trim().toLowerCase()] || l;
}
