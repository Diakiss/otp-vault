# ADR-0006 — Chaîne d'outils et chaîne d'approvisionnement

- **Statut** : acceptée (plan de la phase 1 validé le 2026-11-24)
- **Date** : 2026-11-24
- **Remplace** : Vite, Vitest et Playwright, prévus dans le plan initial

## Contexte

Chaque dépendance est du code tiers qui s'exécute, au moins sur le poste de développement. L'extension manipule
des secrets : la chaîne d'outils doit rester petite, épinglée et vérifiable. La phase 0 a montré qu'esbuild et
l'exécution native de TypeScript par Node 24 suffisaient à tout le banc d'essai.

## Décision

| Rôle | Outil | Paquets installés | Remarque |
| --- | --- | --- | --- |
| Interface (livré) | Preact 11 | 1 | Seule dépendance d'exécution à ce stade |
| Typage | TypeScript **6.0.3** | — | `typescript-eslint` exige < 6.1 : TypeScript 7 attendra son support |
| Construction | esbuild | 2 | Remplace Vite, dont le serveur de développement est inutile pour une extension |
| Tests unitaires | `node:test` + fast-check | 0 + 2 | Remplace Vitest (36 paquets avec Vite) ; couverture native de Node, seuils bloquants |
| Analyse statique | ESLint 10 + `typescript-eslint` + `no-unsanitized` | 97 | Fait respecter mécaniquement les règles de sécurité |
| Bout en bout | `puppeteer-core` | 25 | ADR-0005 |

Total : 132 paquets, dont **1 seul livré** dans l'extension.

### Règles de la chaîne d'approvisionnement

- `.npmrc` : `ignore-scripts=true` (aucun script d'installation tiers ne s'exécute) et `save-exact=true`.
- Installation avec `npm install --before=<aujourd'hui − 14 jours>` : on n'adopte pas une version publiée depuis
  moins de deux semaines, délai pendant lequel la plupart des publications compromises sont repérées.
- **Exception pour les correctifs de sécurité**, documentée au cas par cas. Premier cas, le 2026-11-24 :
  minimatch < 11.0.1 (GHSA-g3hv-75wg-m249, déni de service, sévérité modérée), arrivé par ESLint.
  Retenus : eslint 10.15.0 (publié 11 jours plus tôt) et typescript-eslint **8.73.0** (8 jours), plutôt que
  8.74.0, publié la veille. `npm audit` : 0 vulnérabilité.
- Intégration continue : actions GitHub épinglées par SHA de commit ; Dependabot avec un délai de 14 jours.
- `scripts/check-bundle.ts` refuse, dans les fichiers livrés, `eval(`, `new Function(` et toute URL `http(s)://`.
  Les exceptions sont des valeurs exactes et justifiées : les trois espaces de noms XML (SVG, MathML, XHTML) que
  Preact passe à `createElementNS`. La phase 3 ajoutera l'URL jsDelivr embarquée par zxing-wasm (ADR-0003).

## Constats de la phase 1

- **Piège des tests de CSP** : `page.evaluate` de Puppeteer passe par le protocole de débogage, qui exempte `eval`
  de la CSP par défaut (`allowUnsafeEvalBlockedByCSP: true`), pour que la console DevTools reste utilisable.
  Un test de CSP doit donc évaluer avec `Runtime.evaluate` et `allowUnsafeEvalBlockedByCSP: false`. Constaté en
  phase 1 : la première version du test de fumée voyait `eval` « autorisé » à tort ; la version corrigée le voit
  bloqué. Un essai sur une copie privée de Trusted Types confirme que le test détecte bien la régression.
- Preact contient une écriture `innerHTML`, qui ne sert qu'à `dangerouslySetInnerHTML`. Deux barrières
  indépendantes la neutralisent : la règle ESLint qui interdit cet attribut, et Trusted Types à l'exécution.
- Puppeteer 25 transmet les erreurs de page comme `unknown` : toujours les rétrécir avant usage.

## Conséquences

- Les tests unitaires ne visent pas les fichiers `.tsx` : la logique vit dans des fichiers `.ts` (domaine et
  modèles de vue), l'interface est couverte par les tests de bout en bout.
- `npm run verify` (types, lint, tests et couverture, construction, contrôle des fichiers livrés) est la porte
  d'entrée unique, en local comme en CI.
- À réévaluer quand `typescript-eslint` prendra en charge TypeScript 7.

## Constats de la publication (2026-12-12)

- **Deuxième exception pour un correctif de sécurité.** La première CI sur GitHub a échoué sur `npm audit`, pour deux
  outils de développement arrivés par ESLint ; aucun n'entre dans l'extension.
  - `cross-spawn` 7.0.6 : trois injections de commandes sous Windows, sévérité critique (GHSA-ghv9-86vm-4v8m,
    GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f). Retenu : **7.1.1**, publié 13 jours et 23 heures plus tôt, premier à
    corriger les trois avis, plutôt que 7.1.2, publié près de 5 heures après lui.
  - `minimatch` 11.0.9 : GHSA-3924-r96c-gp9w, sévérité faible. Retenu : **11.0.10**, publié 12 jours plus tôt.
  - Mêmes dépendances qu'avant, aucun script d'installation. Les plages d'ESLint admettent ces versions : seul le
    fichier de verrouillage change. `npm audit` : 0 vulnérabilité.
- **`npm audit --omit=dev` ne suffit pas** : il ignore les outils de développement, que la CI audite. C'est ce qui a
  laissé passer ces avis avant la publication. Les vérifications locales passent désormais par `npm run audit`,
  comme la CI.
- **gitleaks-action au premier push d'une branche** : l'action analyse les commits poussés à partir du parent du
  premier. Quand ce premier commit est celui qui ouvre l'historique, il n'a pas de parent : git refuse la plage et
  l'analyse échoue avant de commencer. Sans conséquence ensuite : les pushes suivants et les PR ont une plage valide.
  L'historique complet avait été analysé en local (`gitleaks git`), sans aucune fuite.
