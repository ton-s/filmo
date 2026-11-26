// Lecteur de playlists IPTV (M3U / M3U8 / Xtream Codes) fournies par l'utilisateur.
import { idb } from './store.js';

export const PRESETS = [
  {
    name: 'Chaînes gratuites — France',
    type: 'url',
    url: 'https://iptv-org.github.io/iptv/countries/fr.m3u',
    note: 'Flux publics en libre accès répertoriés par le projet iptv-org.',
  },
  {
    name: 'Chaînes francophones (monde)',
    type: 'url',
    url: 'https://iptv-org.github.io/iptv/languages/fra.m3u',
    note: 'Toutes les chaînes publiques en français (iptv-org).',
  },
];

/** Analyse un fichier M3U étendu. */
export function parseM3U(text) {
  const lines = String(text).split(/\r?\n/);
  const out = [];
  let cur = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) cur = parseExtinf(line);
    else if (line.startsWith('#EXTGRP:')) {
      if (cur && !cur.group) cur.group = line.slice(8).trim();
    } else if (line.startsWith('#')) continue;
    else if (/^(https?|rtmp|rtsp):\/\//i.test(line)) {
      const ch = cur || { name: line.split('/').pop() || 'Flux', logo: '', group: '' };
      ch.url = line;
      ch.group = ch.group || 'Autres';
      out.push(ch);
      cur = null;
    }
  }
  return out;
}

function parseExtinf(line) {
  // La virgule de séparation est la première hors guillemets.
  let inQ = false;
  let comma = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQ = !inQ;
    else if (c === ',' && !inQ) {
      comma = i;
      break;
    }
  }
  const attrsPart = comma >= 0 ? line.slice(0, comma) : line;
  const name = comma >= 0 ? line.slice(comma + 1).trim() : '';
  const attrs = {};
  attrsPart.replace(/([\w-]+)="([^"]*)"/g, (_, k, v) => {
    attrs[k.toLowerCase()] = v;
    return '';
  });
  return {
    name: name || attrs['tvg-name'] || 'Sans nom',
    logo: attrs['tvg-logo'] || '',
    group: (attrs['group-title'] || '').trim(),
    tvgId: attrs['tvg-id'] || '',
  };
}

export function xtreamUrl({ server, username, password }) {
  const base = server.replace(/\/+$/, '');
  const u = new URL(base + '/get.php');
  u.searchParams.set('username', username);
  u.searchParams.set('password', password);
  u.searchParams.set('type', 'm3u_plus');
  u.searchParams.set('output', 'm3u8');
  return u.href;
}

const memo = new Map();

export class PlaylistError extends Error {}

/** Charge et analyse une playlist enregistrée. */
export async function load(p, { force = false } = {}) {
  if (!force && memo.has(p.id)) return memo.get(p.id);
  let text;
  if (p.type === 'file') {
    text = await idb.get('playlist:' + p.id);
    if (!text) throw new PlaylistError('Le fichier de cette playlist n’est plus disponible. Ré-importez-le.');
  } else {
    const url = p.type === 'xtream' ? xtreamUrl(p) : p.url;
    let r;
    try {
      r = await fetch(url, { cache: force ? 'reload' : 'default' });
    } catch {
      const mixed = location.protocol === 'https:' && url.startsWith('http:');
      throw new PlaylistError(
        mixed
          ? 'Cette playlist est en http:// et l’application en https:// : le navigateur bloque le chargement. Téléchargez le fichier .m3u puis importez-le.'
          : 'Impossible de télécharger la playlist (réseau ou restriction CORS du fournisseur). Téléchargez le fichier .m3u puis importez-le.',
      );
    }
    if (!r.ok) throw new PlaylistError(`Le serveur de la playlist a répondu ${r.status}.`);
    text = await r.text();
  }
  if (!/#EXTM3U|#EXTINF/i.test(text.slice(0, 5000))) throw new PlaylistError('Ce fichier ne ressemble pas à une playlist M3U.');
  const channels = parseM3U(text);
  const groups = new Map();
  channels.forEach((c, i) => {
    c.idx = i;
    if (!groups.has(c.group)) groups.set(c.group, []);
    groups.get(c.group).push(c);
  });
  const res = { channels, groups };
  memo.set(p.id, res);
  return res;
}

export function forget(id) {
  memo.delete(id);
}

export async function saveFile(id, text) {
  await idb.set('playlist:' + id, text);
}

/** Recherche de chaînes dans les playlists déjà chargées en mémoire. */
export function searchLoaded(q, limit = 30) {
  const n = q.toLowerCase();
  const out = [];
  for (const { channels } of memo.values()) {
    for (const c of channels) {
      if (c.name.toLowerCase().includes(n)) out.push(c);
      if (out.length >= limit) return out;
    }
  }
  return out;
}
