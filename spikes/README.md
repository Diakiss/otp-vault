# Phase 0 — bancs d'essai (code jetable)

Code d'exploration, **pas** le produit : il mesure et vérifie les hypothèses du plan.
Les décisions qui en découlent sont consignées dans [`../docs/adr/`](../docs/adr/README.md).

## Prérequis

- Node 24 ou plus récent (exécute TypeScript nativement).
- Google Chrome et/ou Brave installés dans `/Applications` (macOS).

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm ci` | Installe les dépendances épinglées, sans script d'installation (voir `.npmrc`). |
| `npm run typecheck` | Vérifie les types des deux projets (scripts Node et extension). |
| `npm run fixtures` | Génère les QR synthétiques dans `out/fixtures/`. |
| `npm run build` | Construit les 4 extensions de test dans `dist/` et analyse les bundles. |
| `npm run bench:node` | Mesures de référence hors navigateur. |
| `npm run test:browsers` | Banc complet dans Chrome et Brave (headless, profils temporaires). Un seul navigateur : `npm run test:browsers -- --browser=chrome`. |

## Contenu

- `src/extension/` : extension « banc d'essai » (CSP stricte, service worker, pages de diagnostic et de test caméra).
- `src/control-open/`, `src/control-silent/`, `src/probe/` : témoins et sonde du test de messagerie externe.
- `src/fixtures/` : générateur de QR Google Authenticator synthétiques (encodeur protobuf, rendu « écran filmé », vidéo Y4M).
- `src/shared/` : contrats partagés entre l'extension et le pilote Node.
- `scripts/runner/` : pilote Puppeteer (installation par le protocole de débogage, arrêt du service worker, caméra simulée, page hostile).

## Sécurité

- Aucun vrai secret : les fixtures viennent d'un générateur pseudo-aléatoire déterministe, et les pages n'affichent
  jamais le contenu d'un QR lu (seulement son empreinte et son schéma).
- Profils de navigateur temporaires, supprimés après chaque exécution. Aucune requête réseau sortante (`connect-src 'self'`).
- `out/` et `dist/` sont générés et ignorés par Git.
