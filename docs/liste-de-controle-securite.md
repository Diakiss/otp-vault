# Liste de contrôle de sécurité — OTP Vault 1.0

Revue de sécurité de la version 1.0 (plan initial, phase 7). Chaque point est rattaché à la décision qui le fonde
et à la preuve qui le vérifie.

- ✅ : point vérifié automatiquement par `npm run verify`, par les tests de bout en bout (Chrome et Brave) ou par
  `npm run package`.
- ☐ : point à vérifier à la main, procédure en fin de document.

Le tag `v1.0.0` n'est posé qu'une fois tous les points cochés.

## Surface d'attaque

- ✅ **Cinq permissions seulement**, aucune ne déclenche d'avertissement à l'installation : `storage`, `alarms`,
  `idle`, `offscreen`, `clipboardWrite`. Fondements : ADR-0001, ADR-0013. Preuve : `tests/unit/manifest.test.ts`.
- ✅ **Aucun accès aux pages** : ni `host_permissions`, ni `content_scripts`, ni `web_accessible_resources`, ni
  permission facultative. Preuve : `tests/unit/manifest.test.ts`.
- ✅ **Messagerie externe fermée** : `externally_connectable` vide, aucun écouteur externe. Une extension sonde
  n'atteint pas OTP Vault, alors qu'elle joint une extension témoin. Fondements : ADR-0001, ADR-0010. Preuves :
  `tests/unit/manifest.test.ts`, `tests/e2e/vault.e2e.ts`.
- ✅ **CSP stricte et Trusted Types** sur chaque page : `eval`, `new Function` et `innerHTML` sont bloqués.
  Fondement : ADR-0001. Preuves : `tests/unit/manifest.test.ts` ; `smoke`, `pages` et `import.e2e.ts`.
- ✅ **Identifiant fixe** par la clé publique du manifest ; la clé privée n'entre jamais dans le dépôt (`.gitignore`,
  gitleaks). Fondement : ADR-0004. Preuves : `tests/unit/manifest.test.ts`, `tests/unit/extension-id.test.ts`.

## Messagerie

- ✅ **Seules les pages de l'extension** joignent le service worker (identifiant, origine, adresse) ; chaque page n'a
  droit qu'à certaines actions. Fondements : ADR-0010, ADR-0011, ADR-0013. Preuves :
  `tests/unit/messaging/sender-policy.test.ts`, `router.test.ts`, `router-pages.test.ts`.
- ✅ **Chaque message est validé** : forme exacte, longueurs bornées, fuzzing ; un défaut inattendu devient
  `erreur-interne`, sans aucun détail. Preuves : `tests/unit/messaging/guards.test.ts`, `router.test.ts`.
- ✅ **Les comptes importés sont revalidés** par le service worker, qui ne fait jamais confiance à une page. Preuve :
  `tests/unit/messaging/account-dto.test.ts`.

## Coffre et cryptographie

- ✅ **Argon2id** (256 Mio, 3 passes, 4 voies), vérifié par les vecteurs de référence et de la RFC 9106 ; bornes des
  paramètres. Fondements : ADR-0002, ADR-0009. Preuves : `tests/unit/core/crypto/argon2id-kdf.test.ts`, `kdf.test.ts`.
- ✅ **AES-256-GCM** avec un IV neuf à chaque chiffrement, en-tête authentifié, vérifié par les vecteurs de la
  spécification GCM. Preuves : `tests/unit/core/crypto/aead.test.ts`, `vault-cipher.test.ts`.
- ✅ **Toute modification de l'enveloppe est détectée** : chacun des neuf champs, chaque bit chiffré (fuzzing).
  Preuves : `tests/unit/core/crypto/vault-envelope.test.ts`, `tests/unit/core/vault/vault-service.test.ts`.
- ✅ **Nouvelle DEK au changement de phrase de passe** ; tentatives limitées, même après un redémarrage. Preuves :
  `tests/unit/core/vault/vault-service.test.ts`, `unlock-throttle.test.ts`.
- ✅ **Clé jamais écrite sur disque** : coffre verrouillé après un redémarrage du navigateur, déverrouillé après un
  simple arrêt du service worker. Preuve : `tests/e2e/vault.e2e.ts`.

## Verrouillage

- ✅ **Verrouillage après le délai d'inactivité** (alarme), à la session verrouillée, ou si l'horloge recule ; seules
  les actions de l'utilisateur repoussent l'échéance. Fondement : ADR-0010. Preuves :
  `tests/unit/core/vault/auto-lock.test.ts`, `lock-policy.test.ts`, `tests/e2e/vault.e2e.ts`, `pages.e2e.ts`.

## Import et QR

- ✅ **Lecteur protobuf borné**, liens `otpauth://` stricts, fuzzing sans aucune exception ; libellés nettoyés.
  Fondement : ADR-0008. Preuves : `tests/unit/core/import/`.
- ✅ **Aucune requête réseau** pendant l'import : le `.wasm` de zxing vient de l'extension, et son empreinte est
  vérifiée à la construction. Fondements : ADR-0003, ADR-0012. Preuves : `tests/e2e/import.e2e.ts`,
  `scripts/build.ts`.
- ✅ **Caméra éteinte dès la lecture finie**, aucune image conservée, champ de collage vidé, secrets remis à zéro
  après l'import. Preuves : `tests/e2e/import.e2e.ts`, `tests/unit/ui/import-session.test.ts`.

## Interface

- ✅ **Aucun secret affiché** : les pages ne reçoivent que les codes ; masquage facultatif sans aucun chiffre visible.
  Fondements : ADR-0001, ADR-0011. Preuves : `tests/unit/messaging/router.test.ts`, `tests/unit/ui/code-display.test.ts`,
  `pages.e2e.ts`.
- ✅ **Frontière de l'interface** : les pages n'accèdent ni au stockage ni aux modules du coffre et du chiffrement
  (règle ESLint) ; aucune écriture HTML par chaîne. Preuve : `eslint.config.js` (`npm run lint`).
- ✅ **Phrase de passe jamais gardée** par les pages après usage ; aucune saisie automatique ni correcteur
  orthographique. Fondement : ADR-0011.

## Presse-papiers

- ✅ **Vidé 30 s après une copie** par un document hors écran, refermé ensuite ; option désactivable. Le code copié
  n'est jamais envoyé au service worker, et le document n'obéit qu'à lui. Fondement : ADR-0013. Preuves :
  `tests/e2e/hardening.e2e.ts`, `tests/unit/messaging/clipboard-messages.test.ts`, `tests/unit/core/clipboard/`.

## Chaîne d'approvisionnement et fichiers livrés

- ✅ **Trois dépendances d'exécution** (preact, hash-wasm, zxing-wasm), à version exacte, publiées depuis plus de
  14 jours, sans script d'installation (`.npmrc`) ; leurs dépendances ne sont que des types ; `npm audit` sans
  vulnérabilité. Fondement : ADR-0006.
- ✅ **Fichiers livrés contrôlés** : liste exacte des fichiers, ni `eval` ni `new Function`, aucune URL distante hors
  des exceptions exactes et justifiées. Fondements : ADR-0006, ADR-0013. Preuves : `npm run check:bundle`,
  `tests/unit/bundle-rules.test.ts`, `build-layout.test.ts`.
- ✅ **Paquet reproductible** : la même version du code donne toujours la même empreinte SHA-256. Preuves :
  `npm run package` exécuté deux fois, `tests/unit/zip.test.ts`, `png.test.ts`, `icon.test.ts`.

## Dépôt et tests

- ✅ **Aucun secret dans l'historique** (gitleaks avant chaque commit et en CI, exceptions limitées à leur valeur
  exacte) ; aucun caractère invisible ni d'inversion du sens d'écriture (`npm run check:sources`).
- ✅ **Garde-fous du code** : TypeScript strict, ESLint strict, couverture d'au moins 95 % des lignes (100 % des
  fichiers de chaque phase), essai de mutation à chaque phase.

## À vérifier à la main

Ces points dépendent d'un vrai matériel ou d'une vraie session : un test automatique ne peut pas les simuler. Chacun
se fait avec un export synthétique, jamais avec un vrai export de Google Authenticator.

- ☐ **Verrouillage avec la session macOS** (ADR-0001) : coffre déverrouillé, verrouiller l'écran
  (`Ctrl + Cmd + Q`), attendre 20 s, rouvrir la session. Attendu : la popup demande la phrase de passe.
- ☐ **Arrêt naturel du service worker** : coffre déverrouillé, ne plus toucher au navigateur pendant 1 minute, puis
  ouvrir la popup. Attendu : codes affichés sans phrase de passe.
- ☐ **Vraie webcam face à un vrai écran de téléphone** (ADR-0003, ADR-0012) : générer les images synthétiques de la
  phase 0 (`cd spikes && npm ci && npm run fixtures`), afficher sur le téléphone `spikes/out/fixtures/ga-lot-10--net.png`,
  puis la lire avec la caméra de l'assistant. Attendu : 10 comptes dans l'aperçu, voyant de la caméra éteint juste
  après.
- ☐ **Invite d'autorisation de la caméra**, puis refus (ADR-0012) : première utilisation, autoriser ; puis, dans les
  réglages du site de l'extension, bloquer la caméra et réessayer. Attendu : message « Accès à la caméra refusé ».
- ☐ **Capture HEIC ou WebP d'un vrai téléphone** (ADR-0012) : photographier l'image synthétique avec le téléphone,
  transférer la capture sans passer par le cloud, l'importer, puis la supprimer. Attendu : comptes lus.
- ☐ **Raccourci `Alt+Shift+O`** dans Chrome et Brave (ADR-0011). Attendu : la popup s'ouvre ; sinon, choisir un autre
  raccourci dans la page des raccourcis du navigateur.
- ☐ **Rendu de la vraie popup**, en thème clair puis sombre (ADR-0011) : textes lisibles, rien de coupé.
- ☐ **VoiceOver** (ADR-0011) : recherche, déplacement aux flèches et copie annoncés.
- ☐ **Presse-papiers vidé dans la vraie popup** (ADR-0013) : copier un code, attendre 30 s, coller dans un éditeur.
  Attendu : rien n'est collé.
- ☐ **Paquet** : `npm run package` deux fois, empreintes identiques ; décompresser l'archive, la charger comme
  extension non empaquetée, et vérifier qu'elle fonctionne.

## Tableau de signature

| Navigateur | Session | Arrêt du worker | Webcam | Invite caméra | HEIC/WebP | Raccourci | Rendu | VoiceOver | Presse-papiers | Paquet |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Chrome | | | | | | | | | | |
| Brave | | | | | | | | | | |
