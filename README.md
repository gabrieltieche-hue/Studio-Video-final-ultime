# Studio Video Web (Studio Short)

Application web autonome de **création de Shorts 9:16**, **clipping vidéo avec contrôle qualité (QC)**, **motion design interactif** et **publication sociale** — prête à tourner en local ou sur Railway.

> **Note sur les dépôts vidéo :**
> - **`studio-video-web`** *(ce dépôt, ex-\`Studio-Video-final-ultime\`)* : studio web autonome complet (interface React, générateur de Shorts par IA, clipping YouTube/MP4, TTS, éditeur motion & publication).
> - **[`Studio-Video`](https://github.com/gabrieltieche-hue/Studio-Video)** : moteur serveur headless piloté à distance par ChatGPT / Claude via MCP & OpenAPI Actions.

## Fonctionnalités principales

- **Studio de création & montage 9:16** : primitives motion design, sous-titres synchronisés, B-roll curaté, musique & SFX.
- **Clipping vertical intelligent** : téléchargement (`yt-dlp`), recadrage intelligent, sous-titrage et vérifications QC avant export MP4 via FFmpeg + Chromium.
- **Synthèse vocale & normalisation française** : génération audio et alignement mot à mot.
- **Recherche de sujets & planification sociale** : gestion de `video-agent/shorts-topics.csv` et file de publication planifiée.

## Prérequis

- **Node.js 22+** (`npm`)
- **FFmpeg** et **Chromium** (inclus automatiquement dans le `Dockerfile`)
- Optionnel selon les fonctions : `GEMINI_API_KEY`, `ELEVENLABS_API_KEY`, `yt-dlp`

## Démarrage local

```bash
npm install
cp .env.example .env
npm run dev
```

L’application démarre sur `http://localhost:3000`.

## Scripts utiles

| Commande | Action |
|---|---|
| `npm run dev` | Lance le serveur Express + Vite en développement |
| `npm run build` | Compile le frontend dans `dist/` |
| `npm run start` | Démarre le serveur en mode production |
| `npm run lint` | Vérifie le typage TypeScript (`tsc --noEmit`) |
| `npm test` | Exécute la suite de tests unitaires (`src/engine` & `src/server`) |

## Déploiement (Railway + Docker)

Le dépôt utilise un déploiement unique basé sur **`Dockerfile`** + **`railway.json`** avec un volume persistant monté sur `/app/storage` (`STORAGE_DIR=/app/storage`).
Un exemple de workflow cron pour réveiller `/api/social/cron-tick` est fourni dans `deploy/github-cron-wakeup.yml`.
