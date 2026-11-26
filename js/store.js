// Persistance locale (localStorage + IndexedDB). Rien ne quitte l'appareil.
const NS = 'filmo:';
const listeners = new Map();

export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
  return () => listeners.get(evt).delete(fn);
}
export function emit(evt, data) {
  listeners.get(evt)?.forEach((fn) => {
    try {
      fn(data);
    } catch (e) {
      console.error(e);
    }
  });
}

function read(k, d) {
  try {
    const v = localStorage.getItem(NS + k);
    return v ? JSON.parse(v) : d;
  } catch {
    return d;
  }
}
function write(k, v) {
  try {
    localStorage.setItem(NS + k, JSON.stringify(v));
  } catch (e) {
    console.warn('Stockage impossible', e);
  }
}

export const keyOf = (item) => `${item.type}:${item.id}`;

/** Ne garde que ce qu'il faut pour réafficher une carte. */
export function slim(item) {
  const { type, id, title, poster, backdrop, year, rating, sub } = item;
  return { type, id, title, poster, backdrop, year, rating, sub };
}

const DEFAULT_SETTINGS = {
  tmdbKey: '',
  region: 'FR',
  lang: 'fr-FR',
  tvMode: 'auto', // auto | on | off
  providers: [], // abonnements : [{ id, name, logo }]
};

export const settings = {
  get() {
    return { ...DEFAULT_SETTINGS, ...read('settings', {}) };
  },
  set(patch) {
    write('settings', { ...settings.get(), ...patch });
    emit('settings', settings.get());
  },
};

export const myList = {
  all() {
    return read('list', []);
  },
  has(item) {
    const k = keyOf(item);
    return myList.all().some((i) => keyOf(i) === k);
  },
  toggle(item) {
    const k = keyOf(item);
    let list = myList.all();
    const had = list.some((i) => keyOf(i) === k);
    list = had ? list.filter((i) => keyOf(i) !== k) : [{ ...slim(item), added: Date.now() }, ...list];
    write('list', list);
    emit('list', list);
    return !had;
  },
};

export const progress = {
  all() {
    return read('progress', {});
  },
  get(key) {
    return progress.all()[key] || null;
  },
  set(key, t, d, item) {
    const all = progress.all();
    all[key] = { t: Math.floor(t), d: Math.floor(d || 0), at: Date.now(), item: slim(item) };
    // Garde les 60 plus récents
    const entries = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 60);
    write('progress', Object.fromEntries(entries));
  },
  remove(key) {
    const all = progress.all();
    delete all[key];
    write('progress', all);
    emit('progress');
  },
  /** Contenus entamés mais pas terminés. */
  recent(n = 20) {
    return Object.entries(progress.all())
      .filter(([, p]) => p.t > 20 && (!p.d || p.t / p.d < 0.94))
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, n)
      .map(([key, p]) => ({ ...p.item, progress: p.d ? p.t / p.d : 0, key }));
  },
};

export const history = {
  all() {
    return read('history', []);
  },
  add(item) {
    const k = keyOf(item);
    const list = [slim(item), ...history.all().filter((i) => keyOf(i) !== k)].slice(0, 30);
    write('history', list);
  },
  clear() {
    write('history', []);
  },
};

export const playlists = {
  all() {
    return read('playlists', []);
  },
  add(p) {
    const list = playlists.all();
    const entry = { id: 'pl' + Date.now().toString(36), ...p };
    list.push(entry);
    write('playlists', list);
    emit('playlists', list);
    return entry;
  },
  remove(id) {
    const list = playlists.all().filter((p) => p.id !== id);
    write('playlists', list);
    idb.del('playlist:' + id).catch(() => {});
    emit('playlists', list);
  },
};

export const favChannels = {
  all() {
    return read('favch', []);
  },
  has(url) {
    return favChannels.all().some((c) => c.url === url);
  },
  toggle(ch) {
    let list = favChannels.all();
    const had = list.some((c) => c.url === ch.url);
    list = had ? list.filter((c) => c.url !== ch.url) : [...list, { name: ch.name, url: ch.url, logo: ch.logo, group: ch.group }];
    write('favch', list);
    emit('favch', list);
    return !had;
  },
};

/** Export / import de toutes les données (pour passer du PC à la TV, par ex.). */
export function exportAll() {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(NS)) out[k.slice(NS.length)] = read(k.slice(NS.length));
  }
  return { app: 'filmo', version: 1, exportedAt: new Date().toISOString(), data: out };
}
export function importAll(json) {
  if (!json || json.app !== 'filmo' || typeof json.data !== 'object') throw new Error('Fichier non reconnu');
  for (const [k, v] of Object.entries(json.data)) write(k, v);
}
export function clearAll() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(NS)) keys.push(k);
  }
  keys.forEach((k) => localStorage.removeItem(k));
  return idb.clear().catch(() => {});
}

/* ---------- Mini clé/valeur IndexedDB (playlists importées depuis un fichier) ---------- */
let dbp;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('filmo', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
function tx(mode, fn) {
  return db().then(
    (d) =>
      new Promise((res, rej) => {
        const t = d.transaction('kv', mode);
        const req = fn(t.objectStore('kv'));
        t.oncomplete = () => res(req && req.result);
        t.onerror = () => rej(t.error);
      }),
  );
}
export const idb = {
  get: (k) => tx('readonly', (s) => s.get(k)),
  set: (k, v) => tx('readwrite', (s) => s.put(v, k)),
  del: (k) => tx('readwrite', (s) => s.delete(k)),
  clear: () => tx('readwrite', (s) => s.clear()),
};
