# ADR-0005 — Tests de bout en bout : Puppeteer plutôt que Playwright

- **Statut** : acceptée (validée par le propriétaire du projet le 2026-11-24)
- **Date** : 2026-11-24
- **Remplace** : le choix de Playwright fait dans le plan initial

## Contexte

Le plan prévoyait Playwright pour les tests de bout en bout (E2E). La phase 0 a dû piloter des extensions MV3 dans
les navigateurs réellement installés.

## Constats

- **Chrome 158 ignore `--load-extension`** (vérifié). Playwright repose sur cette option : avec lui, les extensions
  ne se chargent que dans son Chromium embarqué. Il faudrait donc télécharger ce binaire, et on ne testerait pas
  les navigateurs réellement utilisés.
- **Puppeteer 25 a couvert tous les besoins de la phase 0**, dans Chrome 158 et dans Brave 157 tels qu'installés :
  - `browser.installExtension(chemin)` via le protocole de débogage ;
  - `WebWorker.close()` pour forcer l'arrêt du service worker, indispensable pour tester le verrouillage et la
    survie de `storage.session` ;
  - `worker.evaluate()` dans un service worker ;
  - interception réseau pour simuler une page hostile ;
  - caméra simulée à partir d'un fichier Y4M.
- Le banc complet tourne en environ 100 s par navigateur, sans erreur, avec des résultats identiques d'une exécution à l'autre.

## Décision

Remplacer Playwright par **Puppeteer** (`puppeteer-core`, version épinglée) pour les tests E2E, en pilotant Chrome
et Brave installés (headless, profil temporaire isolé). Vitest reste l'outil des tests unitaires et d'intégration.

## Conséquences

- Le pilote de la phase 0 (`spikes/scripts/runner/`) sert de base aux tests E2E de la phase 1.
- Les tests E2E dépendent des navigateurs installés : en intégration continue, il faudra installer Chrome
  (ou « Chrome for Testing ») sur l'image.
- `puppeteer-core` ne télécharge aucun binaire.
- Playwright sort de la chaîne d'outils : aucune dépendance Playwright dans le projet.
