// Lecteur vidéo plein écran : MP4/WebM natif, HLS (m3u8) via hls.js.
// Pensé pour la télécommande : flèches = avance/retour (VOD) ou zapping (direct).
import { h, icon, fmtTime, img, isTvDevice } from './dom.js';
import { pushTrap, dirOf, isBack } from './spatial.js';
import { pushOverlay } from './overlay.js';
import { progress, favChannels, keyOf } from './store.js';
import { toast } from './ui.js';

let current = null;
let hlsPromise = null;

function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  if (!hlsPromise) {
    hlsPromise = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'vendor/hls.min.js';
      s.onload = () => res(window.Hls);
      s.onerror = () => {
        hlsPromise = null;
        rej(new Error('hls.js introuvable'));
      };
      document.head.append(s);
    });
  }
  return hlsPromise;
}

export function externalPlayerUrl(src) {
  if (/Android/i.test(navigator.userAgent)) {
    const m = src.match(/^(https?):\/\/(.*)$/i);
    if (m) return `intent://${m[2]}#Intent;scheme=${m[1]};type=video/*;end`;
  }
  return 'vlc://' + src;
}

/**
 * @param {object} o
 * @param {string} o.src           URL du flux
 * @param {string} o.title
 * @param {string} [o.subtitle]
 * @param {object} [o.item]        élément du catalogue (pour la reprise)
 * @param {boolean} [o.live]
 * @param {Array} [o.channels]     liste pour le zapping
 * @param {number} [o.index]
 */
export function play(o) {
  if (current) current.destroy();
  current = new Player(o);
  return current;
}

class Player {
  constructor(o) {
    this.o = o;
    this.live = !!o.live;
    this.channels = o.channels || null;
    this.index = o.index || 0;
    this.prevFocus = document.activeElement;
    this.hideTimer = null;
    this.lastSave = 0;
    this.destroyed = false;
    this.build();
    document.getElementById('app').setAttribute('inert', '');
    this.untrap = pushTrap((e) => this.onKey(e));
    this.dismiss = pushOverlay(() => this.destroy());
    this.load(this.live && this.channels ? this.channels[this.index].url : o.src);
  }

  /* ---------------- Construction ---------------- */
  build() {
    const v = (this.video = h('video', { playsinline: true, 'webkit-playsinline': true, preload: 'auto' }));
    v.autoplay = true;
    this.titleEl = h('h2', { class: 'player-title' });
    this.subEl = h('p', { class: 'player-sub' });
    this.btnBack = h('button', { class: 'pbtn', 'aria-label': 'Fermer le lecteur', onclick: () => this.dismiss() }, icon('chevL'));
    this.btnFav = this.live
      ? h('button', { class: 'pbtn', 'aria-label': 'Favori', onclick: () => this.toggleFav() }, icon('starOutline'))
      : null;
    this.btnPlay = h('button', { class: 'pbtn pbtn-main', 'aria-label': 'Lecture/Pause', onclick: () => this.togglePlay() }, icon('pause'));
    this.btnRew = h('button', { class: 'pbtn', 'aria-label': 'Reculer de 10 secondes', onclick: () => this.seekBy(-10) }, icon('rewind'));
    this.btnFwd = h('button', { class: 'pbtn', 'aria-label': 'Avancer de 10 secondes', onclick: () => this.seekBy(10) }, icon('forward'));
    this.btnPrevCh = h('button', { class: 'pbtn', 'aria-label': 'Chaîne précédente', onclick: () => this.zap(-1) }, icon('chevU'));
    this.btnNextCh = h('button', { class: 'pbtn', 'aria-label': 'Chaîne suivante', onclick: () => this.zap(1) }, icon('chevD'));
    this.btnMute = h('button', { class: 'pbtn', 'aria-label': 'Couper le son', onclick: () => this.toggleMute() }, icon('volume'));
    this.btnPip =
      document.pictureInPictureEnabled && !isTvDevice()
        ? h('button', { class: 'pbtn', 'aria-label': 'Image dans l’image', onclick: () => this.togglePip() }, icon('pip'))
        : null;
    this.btnFs = h('button', { class: 'pbtn', 'aria-label': 'Plein écran', onclick: () => this.toggleFs() }, icon('fullscreen'));
    this.timeEl = h('span', { class: 'ptime' }, '0:00');

    // Barre de progression
    this.seekFill = h('div', { class: 'seek-fill' });
    this.seekBuf = h('div', { class: 'seek-buf' });
    this.seekThumb = h('div', { class: 'seek-thumb' });
    this.seek = h(
      'div',
      { class: 'seek', role: 'slider', tabindex: '0', 'aria-label': 'Position de lecture', 'aria-valuemin': '0' },
      h('div', { class: 'seek-track' }, this.seekBuf, this.seekFill),
      this.seekThumb,
    );
    this.bindSeekPointer();

    const liveBadge = h('span', { class: 'live-badge' }, h('i'), 'EN DIRECT');
    this.topRow = [this.btnBack];
    // En direct, le bouton favori rejoint la barre du bas : ↑/↓ restent dédiés au zapping.
    this.ctrlRow = this.live
      ? [this.btnPlay, this.channels ? this.btnPrevCh : null, this.channels ? this.btnNextCh : null, this.btnFav, this.btnMute, this.btnPip, this.btnFs].filter(Boolean)
      : [this.btnRew, this.btnPlay, this.btnFwd, this.btnMute, this.btnPip, this.btnFs].filter(Boolean);

    const left = this.live ? this.ctrlRow.slice(0, this.channels ? 3 : 1) : this.ctrlRow.slice(0, 3);
    const right = this.ctrlRow.slice(left.length);

    this.spinner = h('div', { class: 'spinner big' });
    this.zapEl = h('div', { class: 'zap-banner' });
    this.errorEl = h('div', { class: 'player-error', hidden: true });

    this.el = h(
      'div',
      { class: 'player', 'data-state': 'loading', role: 'dialog', 'aria-label': 'Lecteur vidéo' },
      v,
      h('div', { class: 'player-shade' }),
      h('div', { class: 'player-top' }, this.btnBack, h('div', { class: 'player-titles' }, this.titleEl, this.subEl)),
      h('div', { class: 'player-center' }, this.spinner),
      this.zapEl,
      h(
        'div',
        { class: 'player-bottom' },
        this.live ? h('div', { class: 'live-row' }, liveBadge) : this.seek,
        h('div', { class: 'player-controls' }, h('div', { class: 'pc-left' }, left, this.live ? null : this.timeEl), h('div', { class: 'pc-right' }, right)),
      ),
      this.errorEl,
    );
    this.setTitles();

    // Événements vidéo
    v.addEventListener('playing', () => this.setState('playing'));
    v.addEventListener('pause', () => {
      this.setState('paused');
      this.save(true);
      this.showControls(true);
    });
    v.addEventListener('waiting', () => this.setState('loading'));
    v.addEventListener('canplay', () => this.el.dataset.state === 'loading' && !v.paused && this.setState('playing'));
    v.addEventListener('timeupdate', () => this.onTime());
    v.addEventListener('progress', () => this.onBuffer());
    v.addEventListener('loadedmetadata', () => this.onMeta());
    v.addEventListener('ended', () => {
      this.save(true, true);
      this.showControls(true);
    });
    v.addEventListener('volumechange', () => this.btnMute.replaceChildren(icon(v.muted ? 'mute' : 'volume')));
    v.addEventListener('error', () => {
      if (!this.usingHls) this.fail(v.error);
    });

    // Souris / tactile
    let lastTap = 0;
    v.addEventListener('click', () => {
      const now = Date.now();
      if (now - lastTap < 300) this.toggleFs();
      else if (matchMedia('(hover: none)').matches) this.el.classList.contains('show-ui') ? this.hideControls() : this.showControls();
      else this.togglePlay();
      lastTap = now;
    });
    this.el.addEventListener('mousemove', () => this.showControls(false, false));
    document.getElementById('player-root').append(this.el);
    requestAnimationFrame(() => this.el.classList.add('open'));
    this.showControls();
    this.setupMediaSession();
  }

  setTitles() {
    if (this.live && this.channels) {
      const c = this.channels[this.index];
      this.titleEl.textContent = c.name;
      this.subEl.textContent = c.group || '';
      if (this.btnFav) this.btnFav.replaceChildren(icon(favChannels.has(c.url) ? 'star' : 'starOutline'));
    } else {
      this.titleEl.textContent = this.o.title || '';
      this.subEl.textContent = this.o.subtitle || '';
    }
  }

  /* ---------------- Chargement ---------------- */
  async load(src) {
    this.teardownSource();
    this.src = src;
    this.triedNative = false;
    this.recovered = false;
    this.hideError();
    this.setState('loading');
    const v = this.video;
    const isHls = (this.isHls = /\.m3u8?(\?|#|$)/i.test(src) || (this.live && !/\.(mp4|webm|m4v|mkv|ogv|mp3|aac)(\?|#|$)/i.test(src)));
    if (isHls) {
      let Hls = null;
      try {
        Hls = await loadHls();
      } catch {
        /* repli natif */
      }
      if (this.destroyed || this.src !== src) return;
      if (Hls && Hls.isSupported()) {
        this.usingHls = true;
        const hls = (this.hls = new Hls({ enableWorker: true, lowLatencyMode: this.live, backBufferLength: 30, maxBufferLength: 30 }));
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !this.recovered) {
            this.recovered = true;
            hls.recoverMediaError();
          } else if (!this.triedNative && v.canPlayType('application/vnd.apple.mpegurl')) {
            this.playNative(src);
          } else {
            this.fail({ hls: data });
          }
        });
        hls.loadSource(src);
        hls.attachMedia(v);
        hls.on(Hls.Events.MANIFEST_PARSED, () => this.tryPlay());
        return;
      }
    }
    this.playNative(src);
  }

  playNative(src) {
    this.teardownSource();
    this.triedNative = true;
    this.usingHls = false;
    this.video.src = src;
    this.tryPlay();
  }

  tryPlay() {
    const p = this.video.play();
    if (p && p.catch) {
      p.catch((err) => {
        if (err && err.name === 'NotAllowedError') {
          // Lecture auto bloquée : on attend une action de l'utilisateur.
          this.setState('paused');
          this.showControls(true);
        }
      });
    }
  }

  teardownSource() {
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    const v = this.video;
    if (v.getAttribute('src')) {
      v.removeAttribute('src');
      v.load();
    }
  }

  onMeta() {
    const v = this.video;
    if (!this.live && this.o.item && !this.resumed) {
      this.resumed = true;
      const p = progress.get(keyOf(this.o.item));
      if (p && p.t > 30 && (!v.duration || p.t < v.duration - 60)) {
        v.currentTime = p.t;
        toast(`Reprise à ${fmtTime(p.t)}`, {
          action: 'Depuis le début',
          onAction: () => {
            v.currentTime = 0;
          },
        });
      }
    }
    this.seek.setAttribute('aria-valuemax', String(Math.floor(v.duration || 0)));
  }

  /* ---------------- État & interface ---------------- */
  setState(s) {
    this.el.dataset.state = s;
    this.btnPlay.replaceChildren(icon(s === 'paused' ? 'play' : 'pause'));
    if (s === 'playing') {
      this.requestWakeLock();
      this.scheduleHide();
    }
    if (navigator.mediaSession) navigator.mediaSession.playbackState = s === 'paused' ? 'paused' : 'playing';
  }

  showControls(sticky = false, focus = true) {
    const wasHidden = !this.el.classList.contains('show-ui');
    this.el.classList.add('show-ui');
    if (wasHidden && focus && document.body.classList.contains('kbd') && !this.el.contains(document.activeElement)) {
      this.btnPlay.focus({ preventScroll: true });
    }
    clearTimeout(this.hideTimer);
    if (!sticky) this.scheduleHide();
  }
  scheduleHide() {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      if (!this.video.paused && this.errorEl.hidden) this.hideControls();
    }, 4000);
  }
  hideControls() {
    this.el.classList.remove('show-ui');
    if (this.el.contains(document.activeElement)) this.el.focus?.();
  }

  onTime() {
    const v = this.video;
    if (this.live) return;
    const d = v.duration || 0;
    const pct = d ? (v.currentTime / d) * 100 : 0;
    this.seekFill.style.width = pct + '%';
    this.seekThumb.style.left = pct + '%';
    this.timeEl.textContent = `${fmtTime(v.currentTime)} / ${fmtTime(d)}`;
    this.seek.setAttribute('aria-valuenow', String(Math.floor(v.currentTime)));
    this.seek.setAttribute('aria-valuetext', fmtTime(v.currentTime));
    this.save(false);
  }
  onBuffer() {
    const v = this.video;
    if (this.live || !v.duration || !v.buffered.length) return;
    let end = 0;
    for (let i = 0; i < v.buffered.length; i++) {
      if (v.buffered.start(i) <= v.currentTime + 1) end = Math.max(end, v.buffered.end(i));
    }
    this.seekBuf.style.width = (end / v.duration) * 100 + '%';
  }

  save(force, ended = false) {
    if (this.live || !this.o.item) return;
    const v = this.video;
    const now = Date.now();
    if (!force && now - this.lastSave < 5000) return;
    if (!v.duration || !isFinite(v.duration)) return;
    this.lastSave = now;
    const k = keyOf(this.o.item);
    if (ended) progress.set(k, v.duration, v.duration, this.o.item);
    else if (v.currentTime > 5) progress.set(k, v.currentTime, v.duration, this.o.item);
  }

  /* ---------------- Actions ---------------- */
  togglePlay() {
    const v = this.video;
    if (v.paused || v.ended) this.tryPlay();
    else v.pause();
    this.showControls();
  }
  seekBy(s) {
    const v = this.video;
    if (this.live || !v.duration) return;
    v.currentTime = Math.max(0, Math.min(v.duration - 1, v.currentTime + s));
    this.onTime();
    this.flash(s > 0 ? `+${s} s` : `${s} s`);
  }
  flash(text) {
    let f = this.el.querySelector('.seek-flash');
    if (!f) {
      f = h('div', { class: 'seek-flash' });
      this.el.append(f);
    }
    f.textContent = text;
    f.classList.remove('show');
    void f.offsetWidth;
    f.classList.add('show');
  }
  toggleMute() {
    this.video.muted = !this.video.muted;
  }
  async togglePip() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await this.video.requestPictureInPicture();
    } catch {
      /* non supporté */
    }
  }
  toggleFs() {
    const d = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else if (this.el.requestFullscreen) this.el.requestFullscreen().catch(() => {});
    else if (this.el.webkitRequestFullscreen) this.el.webkitRequestFullscreen();
    else if (this.video.webkitEnterFullscreen) this.video.webkitEnterFullscreen();
  }
  toggleFav() {
    if (!this.channels) return;
    const c = this.channels[this.index];
    const on = favChannels.toggle(c);
    this.btnFav.replaceChildren(icon(on ? 'star' : 'starOutline'));
    toast(on ? `${c.name} ajoutée aux favoris` : `${c.name} retirée des favoris`);
  }
  zap(d) {
    if (!this.channels || this.channels.length < 2) return;
    this.index = (this.index + d + this.channels.length) % this.channels.length;
    const c = this.channels[this.index];
    this.setTitles();
    this.zapEl.replaceChildren(
      h('div', { class: 'zap-logo' }, img(c.logo) || icon('tv')),
      h('div', null, h('div', { class: 'zap-num' }, String(this.index + 1).padStart(3, '0')), h('div', { class: 'zap-name' }, c.name), h('div', { class: 'zap-group' }, c.group)),
    );
    this.zapEl.classList.remove('show');
    void this.zapEl.offsetWidth;
    this.zapEl.classList.add('show');
    clearTimeout(this.zapTimer);
    this.zapTimer = setTimeout(() => this.zapEl.classList.remove('show'), 3000);
    clearTimeout(this.zapLoad);
    // Petit délai : permet d'enchaîner plusieurs zaps sans charger chaque flux.
    this.zapLoad = setTimeout(() => this.load(c.url), 350);
    this.o.onZap?.(c, this.index);
    this.setupMediaSession();
  }

  fail(err) {
    if (this.destroyed) return;
    this.teardownSource();
    this.setState('error');
    const mixed = location.protocol === 'https:' && /^http:/i.test(this.src);
    let detail = 'Le flux est peut-être hors ligne, géo-restreint ou dans un format non pris en charge par le navigateur.';
    if (mixed) detail = 'Ce flux est en http:// alors que l’application est en https:// : le navigateur le bloque par sécurité.';
    else if (err?.hls?.type === 'networkError') detail = 'Le serveur du flux refuse la connexion (hors ligne ou restriction d’accès / CORS).';
    else if (err?.code === 4 && !this.isHls) detail = 'Format vidéo non pris en charge par ce navigateur (essayez VLC).';
    const retry = h('button', { class: 'btn btn-primary', onclick: () => this.load(this.src) }, icon('refresh'), h('span', null, 'Réessayer'));
    const ext = h('a', { class: 'btn btn-secondary', href: externalPlayerUrl(this.src) }, icon('external'), h('span', null, 'Ouvrir dans VLC'));
    const copy = h(
      'button',
      {
        class: 'btn btn-secondary',
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(this.src);
            toast('Lien copié');
          } catch {
            toast('Copie impossible');
          }
        },
      },
      icon('copy'),
      h('span', null, 'Copier le lien'),
    );
    const actions = [retry, ext, copy];
    if (this.channels) actions.push(h('button', { class: 'btn btn-secondary', onclick: () => this.zap(1) }, icon('chevD'), h('span', null, 'Chaîne suivante')));
    this.errorEl.replaceChildren(
      h('div', { class: 'perr-ico' }, icon('alert')),
      h('h3', null, 'Lecture impossible'),
      h('p', null, detail),
      h('div', { class: 'perr-actions' }, actions),
    );
    this.errorEl.hidden = false;
    this.showControls(true);
    if (document.body.classList.contains('kbd')) retry.focus();
  }
  hideError() {
    this.errorEl.hidden = true;
    this.errorEl.replaceChildren();
  }

  /* ---------------- Clavier / télécommande ---------------- */
  onKey(e) {
    const k = e.key;
    const code = e.keyCode;
    const dir = dirOf(e);
    const a = document.activeElement;
    const uiShown = this.el.classList.contains('show-ui');

    if (isBack(e) || k === 'Backspace' || k === 'MediaStop' || code === 413) {
      this.dismiss();
      return true;
    }
    // Touches multimédia
    if (k === 'MediaPlayPause' || code === 179 || code === 10252) return this.togglePlay(), true;
    if (k === 'MediaPlay' || code === 415) return this.tryPlay(), this.showControls(), true;
    if (k === 'MediaPause' || code === 19) return this.video.pause(), true;
    if (k === 'MediaFastForward' || code === 417) return this.seekBy(30), true;
    if (k === 'MediaRewind' || code === 412) return this.seekBy(-10), true;
    if (k === 'ChannelUp' || code === 427 || k === 'PageUp' || k === 'MediaTrackNext') return this.zap(this.live ? 1 : 0), true;
    if (k === 'ChannelDown' || code === 428 || k === 'PageDown' || k === 'MediaTrackPrevious') return this.zap(this.live ? -1 : 0), true;
    if (k === ' ' && a?.tagName !== 'BUTTON') return this.togglePlay(), true;
    if (k === 'f' || k === 'F') return this.toggleFs(), true;
    if (k === 'm' || k === 'M') return this.toggleMute(), true;

    // Direct : ↑/↓ zappent toujours (même si l'interface ou une erreur est affichée)
    if (this.live && this.channels && (dir === 'up' || dir === 'down')) {
      this.zap(dir === 'up' ? -1 : 1);
      return true;
    }

    // Erreur affichée : navigation horizontale simple entre les boutons
    if (!this.errorEl.hidden) {
      const btns = [...this.errorEl.querySelectorAll('.btn'), ...this.topRow];
      if (dir) {
        const i = btns.indexOf(a);
        const n = dir === 'left' || dir === 'up' ? i - 1 : i + 1;
        (btns[(n + btns.length) % btns.length] || btns[0]).focus();
        return true;
      }
      return false;
    }

    if (!uiShown) {
      if (dir === 'left' && !this.live) return this.seekBy(-10), true;
      if (dir === 'right' && !this.live) return this.seekBy(10), true;
      if ((dir === 'up' || dir === 'down') && this.live && this.channels) return this.zap(dir === 'up' ? -1 : 1), true;
      if (k === 'Enter') {
        if (!this.live) this.togglePlay();
        else this.showControls();
        return true;
      }
      if (dir || k === 'Enter') {
        this.showControls();
        this.btnPlay.focus({ preventScroll: true });
        return true;
      }
      return false;
    }

    this.showControls();
    if (!dir) return false; // Entrée : clic natif sur le bouton focalisé
    const rows = [this.topRow, this.live ? null : [this.seek], this.ctrlRow].filter((r) => r && r.length);
    let ri = rows.findIndex((r) => r.includes(a));
    if (ri < 0) {
      this.btnPlay.focus({ preventScroll: true });
      return true;
    }
    const rowEls = rows[ri];
    if (dir === 'left' || dir === 'right') {
      if (a === this.seek) return this.seekBy(dir === 'left' ? -10 : 10), true;
      const i = rowEls.indexOf(a);
      const n = Math.max(0, Math.min(rowEls.length - 1, i + (dir === 'left' ? -1 : 1)));
      rowEls[n].focus({ preventScroll: true });
      return true;
    }
    ri = Math.max(0, Math.min(rows.length - 1, ri + (dir === 'up' ? -1 : 1)));
    const target = rows[ri].includes(this.btnPlay) ? this.btnPlay : rows[ri][0];
    target.focus({ preventScroll: true });
    return true;
  }

  bindSeekPointer() {
    const at = (x) => {
      const r = this.seek.getBoundingClientRect();
      return Math.max(0, Math.min(1, (x - r.left) / r.width));
    };
    let dragging = false;
    const apply = (e) => {
      const v = this.video;
      if (!v.duration) return;
      v.currentTime = at(e.clientX) * v.duration;
      this.onTime();
    };
    this.seek.addEventListener('pointerdown', (e) => {
      dragging = true;
      this.seek.setPointerCapture(e.pointerId);
      apply(e);
      this.showControls(true);
    });
    this.seek.addEventListener('pointermove', (e) => dragging && apply(e));
    this.seek.addEventListener('pointerup', () => {
      dragging = false;
      this.scheduleHide();
    });
  }

  /* ---------------- Intégrations système ---------------- */
  async requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !this.wakeLock) {
        this.wakeLock = await navigator.wakeLock.request('screen');
        this.wakeLock.addEventListener('release', () => (this.wakeLock = null));
      }
    } catch {
      /* refusé */
    }
  }

  setupMediaSession() {
    const ms = navigator.mediaSession;
    if (!ms || typeof MediaMetadata === 'undefined') return;
    const c = this.channels?.[this.index];
    const art = c?.logo || this.o.item?.poster;
    try {
      ms.metadata = new MediaMetadata({
        title: c ? c.name : this.o.title || '',
        artist: c ? c.group || 'TV en direct' : this.o.subtitle || 'Filmo',
        artwork: art ? [{ src: art, sizes: '512x512' }] : [],
      });
      ms.setActionHandler('play', () => this.tryPlay());
      ms.setActionHandler('pause', () => this.video.pause());
      ms.setActionHandler('seekbackward', this.live ? null : () => this.seekBy(-10));
      ms.setActionHandler('seekforward', this.live ? null : () => this.seekBy(30));
      ms.setActionHandler('previoustrack', this.channels ? () => this.zap(-1) : null);
      ms.setActionHandler('nexttrack', this.channels ? () => this.zap(1) : null);
    } catch {
      /* actions non supportées */
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.save(true);
    clearTimeout(this.hideTimer);
    clearTimeout(this.zapLoad);
    clearTimeout(this.zapTimer);
    this.untrap();
    this.teardownSource();
    this.wakeLock?.release?.().catch(() => {});
    const d = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen)?.call(d)?.catch?.(() => {});
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    this.el.classList.remove('open');
    setTimeout(() => this.el.remove(), 250);
    if (!document.querySelector('#modal-root .modal.open')) document.getElementById('app').removeAttribute('inert');
    if (current === this) current = null;
    this.o.onClose?.();
    if (this.prevFocus?.isConnected) this.prevFocus.focus({ preventScroll: true });
    if (navigator.mediaSession) navigator.mediaSession.metadata = null;
  }
}
