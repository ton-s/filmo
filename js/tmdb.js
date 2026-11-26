// Client TMDB (The Movie Database) — métadonnées, affiches, bandes-annonces et
// offres légales « où regarder » (données JustWatch).
import { settings } from './store.js';

const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/';
const memo = new Map();

export class TmdbError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

export function getKey() {
  return (settings.get().tmdbKey || window.FILMO_CONFIG?.tmdbKey || '').trim();
}
export const hasKey = () => !!getKey();

function authorize(url, headers, key) {
  // Jeton v4 (JWT « eyJ… ») → en-tête ; clé v3 (32 caractères) → paramètre.
  if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key;
  else url.searchParams.set('api_key', key);
}

export async function tmdb(path, params = {}, { ttl = 15 * 60e3 } = {}) {
  const key = getKey();
  if (!key) throw new TmdbError('NO_KEY', 'Clé TMDB manquante');
  const s = settings.get();
  const url = new URL(API + path);
  url.searchParams.set('language', s.lang);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  }
  const headers = { accept: 'application/json' };
  authorize(url, headers, key);
  const ck = url.href;
  const hit = memo.get(ck);
  if (hit && Date.now() - hit.t < ttl) return hit.p;
  const p = fetch(url, { headers }).then(async (r) => {
    if (r.status === 401) throw new TmdbError('BAD_KEY', 'Clé TMDB refusée');
    if (r.status === 404) throw new TmdbError('NOT_FOUND', 'Introuvable');
    if (!r.ok) throw new TmdbError('HTTP', `Erreur TMDB (${r.status})`);
    return r.json();
  });
  memo.set(ck, { t: Date.now(), p });
  p.catch(() => memo.delete(ck));
  return p;
}

export async function validateKey(key) {
  const url = new URL(API + '/configuration');
  const headers = { accept: 'application/json' };
  authorize(url, headers, key.trim());
  const r = await fetch(url, { headers });
  return r.ok;
}

export const imgUrl = (path, size = 'w342') => (path ? IMG + size + path : '');

export function norm(r, forceType) {
  const type = forceType || r.media_type || (r.first_air_date !== undefined || r.name !== undefined ? 'tv' : 'movie');
  return {
    type,
    id: r.id,
    title: r.title || r.name || '',
    originalTitle: r.original_title || r.original_name || '',
    poster: imgUrl(r.poster_path, 'w342'),
    backdrop: imgUrl(r.backdrop_path, 'w780'),
    backdropHd: imgUrl(r.backdrop_path, 'w1280'),
    year: (r.release_date || r.first_air_date || '').slice(0, 4),
    rating: r.vote_average || 0,
    votes: r.vote_count || 0,
    overview: r.overview || '',
    genreIds: r.genre_ids || (r.genres || []).map((g) => g.id),
  };
}

export async function list(path, params = {}, type) {
  const d = await tmdb(path, params);
  return {
    page: d.page,
    totalPages: Math.min(d.total_pages || 1, 500),
    items: (d.results || [])
      .filter((r) => r.media_type !== 'person' && (r.poster_path || r.backdrop_path))
      .map((r) => norm(r, type)),
  };
}

/** Entrelace deux listes (films + séries). */
export async function mixed(a, b) {
  const [x, y] = await Promise.all([a.catch(() => ({ items: [] })), b.catch(() => ({ items: [] }))]);
  const out = [];
  for (let i = 0; i < Math.max(x.items.length, y.items.length); i++) {
    if (x.items[i]) out.push(x.items[i]);
    if (y.items[i]) out.push(y.items[i]);
  }
  return { items: out };
}

const genreCache = {};
export async function genres(type) {
  if (!genreCache[type]) {
    genreCache[type] = tmdb(`/genre/${type}/list`, {}, { ttl: 864e5 }).then((d) => d.genres || []);
  }
  return genreCache[type];
}
export async function genreMap() {
  const [m, t] = await Promise.all([genres('movie').catch(() => []), genres('tv').catch(() => [])]);
  const map = {};
  [...m, ...t].forEach((g) => (map[g.id] = g.name));
  return map;
}

export function details(type, id) {
  return tmdb(`/${type}/${id}`, {
    append_to_response: [
      'credits',
      'videos',
      'images',
      'recommendations',
      'similar',
      'watch/providers',
      type === 'movie' ? 'release_dates' : 'content_ratings',
    ].join(','),
    include_video_language: `${settings.get().lang.slice(0, 2)},en,null`,
    include_image_language: `${settings.get().lang.slice(0, 2)},en,null`,
  });
}

export const season = (id, n) => tmdb(`/tv/${id}/season/${n}`);
export const collection = (id) => tmdb(`/collection/${id}`);
export const images = (type, id) =>
  tmdb(`/${type}/${id}/images`, { include_image_language: `${settings.get().lang.slice(0, 2)},en,null` }, { ttl: 864e5 });

export function search(query, page = 1) {
  return list('/search/multi', { query, page, include_adult: 'false' });
}

/** Choisit le meilleur logo-titre (transparent) disponible. */
export function pickLogo(imgs) {
  const logos = imgs?.logos || [];
  if (!logos.length) return '';
  const lang = settings.get().lang.slice(0, 2);
  const best =
    logos.find((l) => l.iso_639_1 === lang) || logos.find((l) => l.iso_639_1 === 'en') || logos.find((l) => !l.iso_639_1);
  return best ? imgUrl(best.file_path, 'w500') : '';
}

/** Choisit la meilleure bande-annonce YouTube. */
export function pickTrailer(videos) {
  const v = (videos?.results || []).filter((x) => x.site === 'YouTube');
  if (!v.length) return null;
  const lang = settings.get().lang.slice(0, 2);
  const rank = (x) =>
    (x.type === 'Trailer' ? 0 : x.type === 'Teaser' ? 10 : 20) +
    (x.iso_639_1 === lang ? 0 : x.iso_639_1 === 'en' ? 3 : 5) +
    (x.official ? 0 : 1);
  return v.sort((a, b) => rank(a) - rank(b))[0];
}

export function certification(d, type) {
  const region = settings.get().region;
  if (type === 'movie') {
    const r = d.release_dates?.results?.find((x) => x.iso_3166_1 === region);
    return r?.release_dates?.find((x) => x.certification)?.certification || '';
  }
  return d.content_ratings?.results?.find((x) => x.iso_3166_1 === region)?.rating || '';
}

/** Offres légales pour la région choisie. */
export function providersFor(d) {
  const region = settings.get().region;
  const p = d['watch/providers']?.results?.[region];
  if (!p) return null;
  const mapP = (arr) =>
    (arr || [])
      .sort((a, b) => a.display_priority - b.display_priority)
      .map((x) => ({ id: x.provider_id, name: x.provider_name, logo: imgUrl(x.logo_path, 'w92') }));
  const free = [...mapP(p.free), ...mapP(p.ads)].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
  return { link: p.link, free, flatrate: mapP(p.flatrate), rent: mapP(p.rent), buy: mapP(p.buy) };
}

export async function watchProviders() {
  const region = settings.get().region;
  const [m, t] = await Promise.all([
    tmdb('/watch/providers/movie', { watch_region: region }, { ttl: 864e5 }),
    tmdb('/watch/providers/tv', { watch_region: region }, { ttl: 864e5 }),
  ]);
  const seen = new Map();
  for (const x of [...(m.results || []), ...(t.results || [])]) {
    if (!seen.has(x.provider_id)) {
      seen.set(x.provider_id, {
        id: x.provider_id,
        name: x.provider_name,
        logo: imgUrl(x.logo_path, 'w92'),
        prio: x.display_priorities?.[region] ?? x.display_priority ?? 999,
      });
    }
  }
  return [...seen.values()].sort((a, b) => a.prio - b.prio);
}

export const REGIONS = {
  FR: 'France',
  BE: 'Belgique',
  CH: 'Suisse',
  LU: 'Luxembourg',
  CA: 'Canada',
  MA: 'Maroc',
  SN: 'Sénégal',
  CI: "Côte d'Ivoire",
};

export const today = () => new Date().toISOString().slice(0, 10);
export const daysFromNow = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
