# Filmo

**Catalogue de films et séries, TV en direct et films libres — moderne, sans publicité, pensé pour la TV, le PC et le mobile.**

Filmo est une application web installable (PWA), sans compte ni pistage, qui fonctionne entièrement dans le navigateur. Aucune donnée ne quitte l'appareil.

## Fonctionnalités

| | |
|---|---|
| 🎬 **Catalogue complet** | Tendances, films et séries populaires, nouveautés, au cinéma, genres, cinéma français… (données TMDB) |
| 📺 **Où regarder légalement** | Pour chaque titre : plateformes gratuites, abonnements, location et achat dans votre pays (données JustWatch) |
| ⭐ **Mes abonnements** | Déclarez vos plateformes (Netflix, Canal+, Prime Video…) : l'accueil affiche leurs catalogues et les fiches indiquent « Abonné » |
| 🆓 **Gratuit et légal** | Une rangée dédiée aux titres disponibles gratuitement (Arte, france.tv, Pluto TV…) |
| ▶️ **Films libres** | Des milliers de classiques du domaine public lisibles directement, via Internet Archive. Les fiches TMDB de films anciens proposent aussi la lecture quand le film est dans le domaine public |
| 📡 **TV en direct (IPTV)** | Playlists M3U/M3U8, comptes Xtream Codes ou fichiers. Ajout en un clic des chaînes publiques gratuites (iptv-org). Groupes, favoris, recherche, zapping ↑/↓ |
| 🎞️ **Fiches riches** | Logo-titre, bande-annonce, casting, saisons et épisodes, saga complète, recommandations |
| ⏯️ **Lecteur intégré** | MP4/WebM et HLS (hls.js), reprise de lecture, plein écran, image dans l'image, touches multimédia, contrôle depuis l'écran verrouillé |
| 🕹️ **Navigation télécommande** | Navigation spatiale aux flèches sur toute l'interface, touche Retour, mémoire de position, mode TV automatique (Tizen, webOS, Fire TV, Android TV…) |
| 💾 **Ma liste & historique** | Liste de favoris, « Reprendre », historique, export/import pour passer du PC à la TV |
| 📴 **Hors ligne** | L'application et les fiches déjà consultées restent accessibles sans réseau |

## Démarrage

### 1. Obtenir une clé TMDB (gratuite)

1. Créez un compte sur [themoviedb.org](https://www.themoviedb.org/signup).
2. Dans **Paramètres → API**, demandez une clé (usage personnel).
3. Dans Filmo : **Réglages → Catalogue (TMDB)**, collez la « clé d'API » (v3) ou le « jeton d'accès en lecture » (v4).

Sans clé, Filmo reste utilisable avec les films libres et la TV en direct.

> Pour une installation familiale, vous pouvez renseigner la clé dans [`config.js`](config.js) : tous vos appareils l'utiliseront sans saisie. Sur un site public, elle sera visible par tous.

### 2. Lancer en local

Aucune compilation : ce sont des fichiers statiques.

```bash
python3 -m http.server 8080
# puis ouvrez http://localhost:8080
```

### 3. Déployer (gratuit)

N'importe quel hébergement statique en HTTPS convient :

- **GitHub Pages** : le workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) publie la branche `main`. Activez *Settings → Pages → Source : GitHub Actions*.
- **Netlify / Vercel / Cloudflare Pages** : glissez-déposez le dossier, sans commande de build.

## Installer l'application

| Appareil | Comment |
|---|---|
| **PC (Chrome, Edge)** | Icône « Installer » dans la barre d'adresse |
| **Android** | Menu ⋮ → *Installer l'application* |
| **iPhone / iPad** | Safari → Partager → *Sur l'écran d'accueil* |
| **TV Samsung / LG** | Ouvrez l'adresse dans le navigateur de la TV et ajoutez-la aux favoris (le mode TV s'active tout seul) |
| **Android TV / Google TV / Fire TV** | Ouvrez l'adresse dans un navigateur (TV Bro, Silk…), ou empaquetez la PWA en application avec [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap) |

### Raccourcis télécommande / clavier

| Touche | Action |
|---|---|
| Flèches | Se déplacer |
| OK / Entrée | Ouvrir, lire |
| Retour / Échap / ⌫ | Revenir en arrière, fermer |
| Lecteur : ← → | Reculer / avancer de 10 s |
| Direct : ↑ ↓, CH+ / CH− | Chaîne précédente / suivante |
| Espace, ⏯ | Lecture / pause |
| F, M | Plein écran, couper le son |

## À savoir sur l'IPTV

- Les flux en `http://` sont **bloqués par les navigateurs** quand l'application est servie en `https://` (contenu mixte). Le lecteur propose alors **« Ouvrir dans VLC »**.
- Certains fournisseurs refusent d'être lus depuis un site web (en-têtes CORS). Vous pouvez importer la playlist en fichier, et ouvrir le flux dans VLC.
- N'ajoutez que des playlists auxquelles vous avez légalement accès.

## Architecture

```
index.html            Point d'entrée
manifest.webmanifest  Manifeste PWA
sw.js                 Service worker (hors ligne + cache API)
config.js             Configuration facultative (clé TMDB par défaut)
css/app.css           Interface responsive « 10-foot »
js/app.js             Routeur, navigation, démarrage
js/spatial.js         Navigation spatiale (télécommande)
js/player.js          Lecteur vidéo (natif + hls.js)
js/tmdb.js            Client TMDB
js/archive.js         Client Internet Archive
js/iptv.js            Analyse M3U / Xtream
js/store.js           Stockage local (localStorage + IndexedDB)
js/ui.js              Composants (cartes, rangées, modales…)
js/views/*            Écrans
vendor/hls.min.js     hls.js 1.5.20 (Apache-2.0)
```

JavaScript moderne sans framework ni étape de build, pour rester léger sur les TV.

## Crédits

- Ce produit utilise l'API TMDB mais n'est ni approuvé ni certifié par TMDB.
- Offres « où regarder » : JustWatch, via TMDB.
- Films libres : [Internet Archive](https://archive.org).
- Chaînes publiques : [iptv-org](https://github.com/iptv-org/iptv).
- Lecture HLS : [hls.js](https://github.com/video-dev/hls.js) (Apache-2.0).
