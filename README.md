# 🎸 StrumTab — Tablatures, Accords & Strumming Patterns Guitare

Application web **100 % statique (sans base locale, prête pour GitHub Pages)** connectée à **5 API publiques gratuites sans clé**, avec **fusion multi-API** (complétion automatique des paroles/accords manquants), **comptes utilisateurs sécurisés** (Web Crypto PBKDF2-SHA-256), **thème clair/sombre**, **accueil personnalisé par utilisateur** et **vérification musicale Tonal.js + BPM audio réel**.

## API publiques gratuites fusionnées (CORS activé)
- **Hugging Face Datasets Server** (`jammai/chords_and_lyrics` — 135 783 morceaux + `ailsntua/Chordonomicon`)
- **LRCLIB API** (`lrclib.net`) — complétion automatique des paroles complètes manquantes
- **Lyrics.ovh API** (`api.lyrics.ovh`) — seconde source de paroles en secours
- **`tombatossals/chords-db`** (via jsDelivr CDN) — positions guitare & diagrammes SVG interactifs
- **iTunes Search API** (`itunes.apple.com` + audio direct `audio-ssl.itunes.apple.com`) — pochettes, genres, extraits 30 s et mesure réelle du BPM
- **Tonal.js (`tonal@6`)** via `esm.sh` — détection harmonique 24 tonalités, degrés romains & conseil capodastre

## Déployer sur GitHub Pages (aucune base locale)
1. Créez un dépôt sur GitHub et poussez ce dossier sur la branche `main` :
   ```bash
   git init
   git add .
   git commit -m "Initial commit StrumTab"
   git branch -M main
   git remote add origin https://github.com/<votre-pseudo>/<votre-repo>.git
   git push -u origin main
   ```
2. Dans **Settings → Pages → Build and deployment**, sélectionnez **GitHub Actions** (le workflow `.github/workflows/pages.yml` est déjà prêt).
3. Votre site sera en ligne automatiquement à `https://<votre-pseudo>.github.io/<votre-repo>/` !

## Aperçu local (optionnel)
```bash
npm start
# ou sans Node : python -m http.server 3000
```
Ouvrez **http://localhost:3000**.
