# Phase 0 — rapport de synthèse

- **Date** : 2026-11-24
- **Statut** : partie automatisée terminée ✅ ; quatre vérifications manuelles restent à faire ([checklist](checklist-manuelle.md)).
- **Environnement** : Apple M1 Pro, macOS 27.2, Chrome 158, Brave 157, Node 24. Edge n'est pas installé sur ce poste.

## Réponses aux questions de la phase 0

| Question | Réponse | Référence |
| --- | --- | --- |
| Peut-on lire à la webcam un QR d'export dense ? | Oui, dès la première image, si le QR fait au moins ~3,8 px par module. Non en dessous de ~3 px par module avec du flou. | ADR-0003 |
| BarcodeDetector ou zxing-wasm ? | zxing-wasm seul : plus rapide (2 à 13 ms contre 13 à 52 ms), plus robuste (lit 20 comptes à 2,77 px par module) et disponible partout. | ADR-0003 |
| Coût d'Argon2id dans le service worker ? | 64 Mio / t = 3 : ~130 ms. 256 Mio / t = 3 : ~570 ms. Paramètres retenus : 256 Mio, t = 3, p = 4. | ADR-0002 |
| La CSP stricte (Trusted Types, `connect-src 'self'`) est-elle acceptée et efficace ? | Oui, dans les pages et dans le service worker : 17 sondes conformes sur 17. | ADR-0001 |
| `externally_connectable: { ids: [] }` ferme-t-il la messagerie externe ? | Oui, même avec un écouteur externe déclaré : 0 appel reçu. | ADR-0001 |
| La caméra fonctionne-t-elle dans un onglet d'extension ? | Oui avec une caméra simulée. L'invite d'autorisation réelle reste à vérifier à la main. | Checklist |
| `storage.session` survit-il à l'arrêt du service worker ? | Oui. Il est vidé au redémarrage du navigateur, alors que `storage.local` est conservé. | ADR-0001 |
| Une alarme réveille-t-elle un service worker arrêté ? | Oui, après 30 s (granularité minimale). | ADR-0001 |
| L'API `idle` signale-t-elle `locked` au verrouillage de la session ? | Non simulable en headless : à vérifier à la main. | Checklist |
| Chrome accepte-t-il encore `--load-extension` ? | Non (Chrome 158 l'ignore) ; Brave 157 oui. L'installation par le protocole de débogage fonctionne dans les deux. | ADR-0004, ADR-0005 |

## Ce qui change dans le plan

1. **Décodage QR** : zxing-wasm seul, plus de BarcodeDetector (ADR-0003).
2. **Argon2id** : 256 Mio / t = 3 / p = 4 au lieu de 64 Mio / t = 3, plancher de lecture relevé à 64 Mio / t = 3 (ADR-0002).
3. **Tests de bout en bout** : Puppeteer au lieu de Playwright (ADR-0005, validée).
4. **`key` dans le manifest dès la phase 1** : sans elle, déplacer le dossier de l'extension rend le coffre inaccessible (ADR-0004).
5. **Contrôle CI du bundle** : exception documentée pour l'URL jsDelivr que zxing-wasm embarque sans l'utiliser.
6. **Pas de Web Worker** : Trusted Types les bloque, et zxing est assez rapide dans le thread principal (ADR-0001).
7. **Ergonomie de l'import** : caméra demandée en 1080p, guide de cadrage, repli par fichier ou par collage d'URI (ADR-0003).

## Points ouverts

- Les quatre vérifications manuelles de la [checklist](checklist-manuelle.md).
- Edge : non testé, car non installé.
- Densité réelle des QR de Google Authenticator (nombre de comptes par QR, niveau de correction) : inconnue.
  Nos fixtures (niveau M, libellés « Émetteur:compte » longs) constituent un pire cas raisonnable.
  À affiner si possible : combien de QR l'export affiche pour un nombre de comptes donné (information non sensible).

## Reproduire

```bash
cd spikes
npm ci
npm run fixtures && npm run build
npm run bench:node
npm run test:browsers
```

Résultats détaillés : [resultats-automatises.md](resultats-automatises.md) (fichier généré). Données brutes : `spikes/out/reports/`.
