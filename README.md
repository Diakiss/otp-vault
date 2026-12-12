# OTP Vault (nom provisoire)

Extension pour navigateurs Chromium (Chrome, Brave, Edge) qui affiche les codes TOTP de comptes importés depuis
Google Authenticator, **hors ligne**, à partir d'un coffre chiffré stocké localement.

> **État : version 1.4.0 (phase 11 terminée).** Elle réunit la 1.0 et sa revue de sécurité, la sauvegarde chiffrée
> (phase 8a), la lecture des exports des versions récentes de Google Authenticator (phase 8b), le déverrouillage par
> empreinte (phase 9), le rappel de sauvegarde (phase 10) et la refonte visuelle (phase 11). Le tag `v1.4.0` sera
> posé une fois faites les vérifications manuelles de la [liste de contrôle](docs/liste-de-controle-securite.md).
> Avant d'importer un compte, lire le [guide d'utilisation](docs/guide-utilisateur.md) : les comptes critiques
> restent sur le téléphone, et la suppression que propose Google Authenticator à la fin de l'export est toujours à
> refuser.

## Sécurité en bref

- Coffre chiffré (Argon2id + AES-256-GCM), clé uniquement en mémoire tant qu'il est déverrouillé, modification de l'enveloppe détectée : [ADR-0001](docs/adr/0001-architecture-coffre-service-worker.md), [ADR-0002](docs/adr/0002-derivation-de-cle-argon2id.md), [ADR-0009](docs/adr/0009-coffre-chiffre.md).
- Aucune requête réseau, aucun code distant, CSP stricte avec Trusted Types, messagerie externe fermée.
- Seules les pages de l'extension joignent le service worker, chacune limitée à ses actions, et chaque message est validé ; verrouillage après 5 min d'inactivité ou quand la session de l'ordinateur se verrouille : [ADR-0010](docs/adr/0010-service-worker-et-messagerie.md).
- Permissions limitées à `storage`, `alarms`, `idle`, `offscreen` et `clipboardWrite`, aucune avec avertissement à l'installation, et sans aucun accès aux sites web.
- Interface : les pages ne voient que les codes, jamais un secret, et peuvent les masquer ; la phrase de passe n'y reste pas après usage : [ADR-0011](docs/adr/0011-interfaces.md).
- Import : QR lus en mémoire par zxing-wasm, servi par l'extension elle-même, sans aucune requête réseau ; aucune image conservée, caméra éteinte dès la lecture finie : [ADR-0012](docs/adr/0012-assistant-d-import.md).
- Presse-papiers vidé 30 s après la copie d'un code, par un document hors écran qui ne le lit jamais ; paquet reproductible, à l'empreinte SHA-256 vérifiable : [ADR-0013](docs/adr/0013-durcissement-v1.md).
- Sauvegarde chiffrée : le coffre tel qu'il est stocké, relu strictement avant tout déchiffrement ; restauration en une seule écriture, avec un sel et une DEK neufs ; aucune permission de plus : [ADR-0014](docs/adr/0014-sauvegarde-chiffree.md).
- Déverrouillage par empreinte (Touch ID, Windows Hello) : clé d'accès de l'appareil et extension PRF de WebAuthn, qui chiffrent une seconde copie de la DEK ; la phrase de passe reste la clé principale, redemandée au moins tous les 14 jours ; aucune permission de plus : [ADR-0015](docs/adr/0015-deverrouillage-par-empreinte.md).
- Rappel de sauvegarde : la popup et les options signalent un coffre jamais exporté, ou modifié depuis le dernier export, en comparant l'empreinte SHA-256 du coffre chiffré à celle de la dernière sauvegarde ; rien n'est déchiffré : [ADR-0016](docs/adr/0016-rappel-de-sauvegarde.md).
- Interface plate et compacte, en clair et en sombre ; les actions récurrentes sont des icônes dessinées pour le projet, avec leur nom pour les lecteurs d'écran et en infobulle ; ni dépendance, ni style en ligne : [ADR-0017](docs/adr/0017-refonte-visuelle.md).
- Menaces couvertes et risques restants : [modèle de menaces](docs/modele-de-menaces.md) ; revue de sécurité : [liste de contrôle](docs/liste-de-controle-securite.md) ; signaler une faille : [SECURITY.md](SECURITY.md).
- Codes calculés par WebCrypto selon les RFC 4226 et 6238, sans dépendance, vérifiés par les vecteurs officiels : [ADR-0007](docs/adr/0007-conventions-du-domaine.md).
- Imports lus par du code écrit à la main, borné et soumis au fuzzing ; libellés nettoyés contre l'usurpation visuelle : [ADR-0008](docs/adr/0008-import-google-authenticator.md).
- Chaîne d'approvisionnement verrouillée : [ADR-0006](docs/adr/0006-chaine-d-outils.md).
- Recherche de secrets par gitleaks, avant chaque commit et en CI. Exceptions limitées à leur valeur exacte (`.gitleaks.toml`) : la clé publique du manifest, et deux clés publiques de test (compte de démonstration de l'import, vecteurs AES-GCM).
- Aucun caractère invisible ni d'inversion du sens d'écriture dans le dépôt (« Trojan Source ») : `npm run check:sources`.
- Toutes les décisions : [registre des ADR](docs/adr/README.md).

## Prérequis

- Node.js 24 ou plus récent (exécute TypeScript nativement).
- Google Chrome et/ou Brave (tests de bout en bout et usage).
- Recommandé : [gitleaks](https://github.com/gitleaks/gitleaks) pour la recherche de secrets avant commit.

## Démarrer

```bash
npm ci                 # dépendances épinglées, sans script d'installation
npm run hooks:install  # active le contrôle avant commit (.githooks/pre-commit)
npm run verify         # types, lint, tests + couverture, construction, contrôle des fichiers livrés
```

Charger l'extension : page des extensions du navigateur → **mode développeur** → **Charger l'extension non
empaquetée** → dossier `dist/`. La page d'accueil s'ouvre alors pour créer le coffre ; la popup s'ouvre ensuite
par l'icône de l'extension ou par `Alt+Shift+O`. Tout l'usage est décrit dans le [guide](docs/guide-utilisateur.md).

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm run build` | Construit l'extension dans `dist/` (`build:watch` pour reconstruire en continu). |
| `npm run typecheck` | Vérifie les types de l'extension, des scripts et des tests. |
| `npm run lint` | Analyse statique, règles de sécurité comprises ; aucun avertissement toléré. |
| `npm test` | Tests unitaires ; échoue sous 95 % de lignes et de fonctions ou 90 % de branches couvertes. |
| `npm run test:e2e` | Reconstruit puis teste l'extension dans les navigateurs installés (`E2E_BROWSERS=chrome,brave`). |
| `npm run check:bundle` | Vérifie la liste exacte des fichiers de `dist/`, et y refuse `eval`, `new Function` et les URL distantes. |
| `npm run check:sources` | Refuse tout caractère invisible, de contrôle ou d'inversion du sens d'écriture dans les fichiers texte du dépôt. |
| `npm run verify` | Enchaîne typecheck, check:sources, lint, test, build et check:bundle. |
| `npm run audit` | Audit des vulnérabilités connues (seuil : élevé). |
| `npm run package` | Construit puis archive l'extension dans `release/` (zip reproductible et son empreinte SHA-256). |
| `npm run key:generate` | Génère la clé de l'extension ; à ne lancer qu'une fois, la clé existe déjà. |

## Identité de l'extension

- ID fixe : **`bfahknpglpohhfgcgcnaapdnnkgeploh`**, dérivé de la clé publique inscrite dans `src/manifest.json` ([ADR-0004](docs/adr/0004-distribution-non-empaquetee.md)).
- Clé privée correspondante : `~/.config/otp-vault/extension-key.pem`, droits 600, **jamais dans le dépôt**.
  Elle ne sert qu'à signer un éventuel paquet CRX ; la perdre ne change pas l'ID tant que le manifest garde sa clé publique.

## Organisation

```
src/          extension : manifest, service worker (background/), interface Preact (ui/ : textes, composants,
              accueil, popup, options, assistant d'import)
  core/       domaine pur, sans API du navigateur ni horloge : calcul des codes (otp/), lecture des imports (import/),
              chiffrement (crypto/), coffre et verrouillage automatique (vault/), effacement du presse-papiers (clipboard/)
  infrastructure/  adaptateurs des API chrome.* : stockage, alarmes, document hors écran, horloge du système
  offscreen/  document hors écran qui vide le presse-papiers
  messaging/  messages entre les pages et le service worker : protocole, validation, droits des pages, routeur, client
  shared/     outils communs du domaine : Result, types nominaux, base64, octets sensibles, lecture stricte du JSON
scripts/      construction, icônes, paquet, contrôles des fichiers livrés et des sources, génération de clé ;
              logique testable dans scripts/lib/
tests/        unit/ (node:test), e2e/ (Puppeteer ; extensions sonde et témoin dans e2e/fixtures/, calcul TOTP
              de référence dans e2e/support/) et fixtures/ (exports synthétiques, images de QR générées)
docs/         guide d'utilisation, modèle de menaces, liste de contrôle de sécurité, décisions d'architecture (adr/)
              et rapports de phases
spikes/       bancs d'essai jetables de la phase 0
```

## Licence

[MIT](LICENSE).
