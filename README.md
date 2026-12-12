# OTP Vault

Extension pour navigateurs Chromium (Chrome, Brave, Edge), en Manifest V3, qui affiche hors ligne les codes TOTP de
comptes importés depuis Google Authenticator. Les secrets restent dans un coffre chiffré local (Argon2id et
AES-256-GCM) ; l'extension ne fait aucune requête réseau.

Pour installer et utiliser l'extension : [guide d'utilisation](docs/guide-utilisateur.md).

## Prérequis

- Node.js 24 ou plus récent : il exécute directement le TypeScript des scripts et des tests.
- Google Chrome ou Brave, pour les tests de bout en bout.
- [gitleaks](https://github.com/gitleaks/gitleaks), pour la recherche de secrets avant chaque commit.

## Démarrer

```bash
npm ci                 # dépendances épinglées, sans script d'installation
npm run hooks:install  # active le contrôle avant commit (.githooks/pre-commit)
npm run verify         # types, lint, tests et couverture, construction, contrôle des fichiers livrés
```

Charger ensuite le dossier `dist/` : page des extensions du navigateur, **mode développeur**, **Charger l'extension
non empaquetée**. `npm run build:watch` reconstruit à chaque modification ; recharger alors l'extension depuis cette
page.

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm run build` | Construit l'extension dans `dist/` (`build:watch` pour reconstruire en continu). |
| `npm run typecheck` | Vérifie les types de l'extension, des scripts et des tests. |
| `npm run lint` | Analyse statique, règles de sécurité comprises ; aucun avertissement toléré. |
| `npm test` | Tests unitaires ; échoue sous 95 % de lignes et de fonctions ou 90 % de branches couvertes. |
| `npm run test:e2e` | Reconstruit puis teste l'extension dans les navigateurs installés (`E2E_BROWSERS=chrome,brave`). |
| `npm run check:bundle` | Vérifie la liste exacte des fichiers de `dist/`, et y refuse `eval`, `new Function` et les URL distantes. |
| `npm run check:sources` | Refuse tout caractère invisible, de contrôle ou d'inversion du sens d'écriture dans les fichiers texte. |
| `npm run verify` | Enchaîne typecheck, check:sources, lint, test, build et check:bundle. La CI le lance, puis l'audit et les tests de bout en bout dans Chrome. |
| `npm run audit` | Audit des vulnérabilités connues, outils de développement compris (seuil : élevé). |
| `npm run package` | Construit puis archive l'extension dans `release/` : zip reproductible et son empreinte SHA-256. |

## Architecture

- Le service worker est le seul à détenir la clé du coffre. Les pages lui envoient des messages validés, chacune
  limitée à ses actions ([ADR-0001](docs/adr/0001-architecture-coffre-service-worker.md),
  [ADR-0010](docs/adr/0010-service-worker-et-messagerie.md)).
- `src/core/` est un domaine pur, sans API du navigateur ni horloge. L'interface ne touche ni à `chrome.storage`, ni
  au coffre, ni au chiffrement (`core/vault/`, `core/crypto/`) : une règle ESLint l'interdit, et elle passe par le
  client de messagerie.
- La logique de l'interface vit dans des fichiers `.ts`, couverts par les tests unitaires ; les composants `.tsx` le
  sont par les tests de bout en bout.
- Chaque décision est consignée dans le [registre des ADR](docs/adr/README.md) ; les menaces couvertes et les
  risques restants, dans le [modèle de menaces](docs/modele-de-menaces.md).

```
src/          manifest, service worker (background/), interface Preact (ui/)
  core/       domaine : codes TOTP (otp/), lecture des imports (import/), chiffrement (crypto/), coffre (vault/),
              effacement du presse-papiers (clipboard/)
  infrastructure/  adaptateurs des API chrome.* : stockage, alarmes, document hors écran, horloge
  offscreen/  document hors écran qui vide le presse-papiers
  messaging/  protocole, validation, droits des pages, routeur, client
  shared/     Result, types nominaux, base64, octets sensibles, lecture stricte du JSON
scripts/      construction, icônes, paquet, contrôles ; logique testable dans scripts/lib/
tests/        unit/ (node:test), e2e/ (Puppeteer) et fixtures/ (exports synthétiques, images de QR générées)
docs/         guide d'utilisation, modèle de menaces, liste de contrôle de sécurité, ADR
spikes/       bancs d'essai de la phase 0, hors de l'extension
```

## Règles du dépôt

- **Rien de distant** : ni requête réseau, ni code chargé d'ailleurs. La CSP impose Trusted Types et interdit les
  styles en ligne, les images `data:` et l'écriture HTML par chaîne.
- **Aucune permission nouvelle** sans ADR : l'extension se limite à `storage`, `alarms`, `idle`, `offscreen` et
  `clipboardWrite`.
- **Dépendances** ([ADR-0006](docs/adr/0006-chaine-d-outils.md)) : versions exactes, aucun script d'installation,
  et `npm install --before=<aujourd'hui − 14 jours>`. Un correctif de sécurité peut déroger à ce délai, en le
  documentant dans l'ADR-0006.
- **Données de test synthétiques uniquement** : vecteurs des RFC et exports générés, jamais un vrai export de Google
  Authenticator ni un vrai secret.
- **Recherche de secrets** par gitleaks, avant chaque commit et en CI ; ses exceptions sont des valeurs exactes,
  justifiées dans `.gitleaks.toml`.

## Identité de l'extension

L'ID `bfahknpglpohhfgcgcnaapdnnkgeploh` découle de la clé publique inscrite dans le champ `key` de
`src/manifest.json` ([ADR-0004](docs/adr/0004-distribution-non-empaquetee.md)). Toute construction a donc le même
ID, et le coffre, que le navigateur range sous cet ID, survit aux mises à jour. **Ne pas modifier ce champ** : un
autre ID rendrait les coffres existants inaccessibles.

## Publier une version

1. Mettre le même numéro de version dans `package.json`, `package-lock.json` et `src/manifest.json`.
2. `npm run package`, puis reporter l'empreinte de l'archive dans la section « Vérifier le paquet » du
   [guide](docs/guide-utilisateur.md).
3. Faire les vérifications manuelles de la [liste de contrôle](docs/liste-de-controle-securite.md), puis poser le
   tag `vX.Y.Z`.

## Sécurité

Pour signaler une faille, sans ticket public : [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE).
