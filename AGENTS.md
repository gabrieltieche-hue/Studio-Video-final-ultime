# Règles du projet — Studio Video Web

## 1. Qualité avant commit
Avant chaque commit sur `main` :
1. Exécuter `npm run lint` (`tsc --noEmit`), `npm test` et `npm run build`.
2. Vérifier qu’aucun projet ou média temporaire de test ne traîne dans `data/saved-projects/` ou `storage/`.
3. Ne jamais committer de secrets, `.env*`, `storage/`, `bun.lock` ni fichiers temporaires (`.tmp_*`).

## 2. Déploiement Railway
- Le déploiement de référence s’appuie sur `Dockerfile` et `railway.json` (volume persistant sur `/app/storage`).
- Après push sur `main`, vérifier `/api/health` et `/api/sync/status` sur l’instance Railway.
