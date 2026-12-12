# Liste de contrôle de sécurité — OTP Vault 1.4

Revue de sécurité de la version 1.4 : celle de la 1.0 (plan initial, phase 7), complétée par la sauvegarde chiffrée
(phase 8a), par la lecture des exports récents de Google Authenticator (phase 8b), par le déverrouillage par
empreinte (phase 9), par le rappel de sauvegarde (phase 10) et par la refonte visuelle (phase 11). Chaque point est rattaché à la décision qui le fonde
et à la preuve qui le vérifie.

- ✅ : point vérifié automatiquement par `npm run verify`, par les tests de bout en bout (Chrome et Brave) ou par
  `npm run package`.
- ☐ : point à vérifier à la main, procédure en fin de document.

Le tag `v1.4.0` n'est posé qu'une fois tous les points cochés, empreinte comprise. Les versions 1.1.0 à 1.3.0,
distribuées en archive pendant le développement, n'ont ni tag ni commit propre : leur code est intégré à celui de la
1.4.0. La version 1.0.0 (commit `8be849a`) n'a pas de tag : elle refuse les exports des versions récentes de Google
Authenticator (ADR-0008).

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
  droit qu'à certaines actions. Fondements : ADR-0010, ADR-0011, ADR-0013, ADR-0014. Preuves :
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
- ✅ **Exports récents de Google Authenticator** : versions 1 et 2 du format lues, toute autre refusée. Avant et
  pendant la lecture, l'assistant rappelle de refuser la suppression des comptes que propose Google Authenticator, et
  le message de refus d'une version le rappelle aussi. Fondements : ADR-0008, ADR-0012. Preuves :
  `tests/unit/core/import/migration-payload.test.ts`, `tests/e2e/import.e2e.ts`.

## Interface

- ✅ **Aucun secret affiché** : les pages ne reçoivent que les codes ; masquage facultatif sans aucun chiffre visible.
  Fondements : ADR-0001, ADR-0011. Preuves : `tests/unit/messaging/router.test.ts`, `tests/unit/ui/code-display.test.ts`,
  `pages.e2e.ts`.
- ✅ **Frontière de l'interface** : les pages n'accèdent ni au stockage ni aux modules du coffre et du chiffrement
  (règle ESLint) ; aucune écriture HTML par chaîne. Preuve : `eslint.config.js` (`npm run lint`).
- ✅ **Phrase de passe jamais gardée** par les pages après usage ; aucune saisie automatique ni correcteur
  orthographique. Fondement : ADR-0011.
- ✅ **Refonte sans nouvelle surface** (phase 11) : icônes dessinées pour le projet et insérées comme SVG, sans
  dépendance, police ni image ; ni style en ligne ni image `data:`, la politique de sécurité ne change pas. Chaque
  bouton a un nom, chaque icône son infobulle ; aucune violation de la politique dans les pages. Fondement :
  ADR-0017. Preuves : `tests/unit/ui/icon-paths.test.ts`, `tests/e2e/design.e2e.ts`, `tests/unit/manifest.test.ts`.

## Presse-papiers

- ✅ **Vidé 30 s après une copie** par un document hors écran, refermé ensuite ; option désactivable. Le code copié
  n'est jamais envoyé au service worker, et le document n'obéit qu'à lui. Fondement : ADR-0013. Preuves :
  `tests/e2e/hardening.e2e.ts`, `tests/unit/messaging/clipboard-messages.test.ts`, `tests/unit/core/clipboard/`.

## Sauvegarde chiffrée (phase 8a)

- ✅ **Le fichier ne contient que le coffre chiffré** : aucun secret ni libellé en clair, sous aucune forme (texte,
  base64, base32, hexadécimal). Fondement : ADR-0014. Preuves : `tests/e2e/backup.e2e.ts`,
  `tests/unit/messaging/backup-messages.test.ts`.
- ✅ **Relu aussi strictement que le coffre**, avant tout déchiffrement ; toute partie chiffrée modifiée est refusée,
  et rien n'est écrit en cas d'échec. Preuves : `tests/unit/core/vault/backup.test.ts`, `vault-backup.test.ts`.
- ✅ **Restauration en une seule écriture**, avec identifiant, sel et DEK neufs ; fusion sans changer la phrase de
  passe du coffre ; coffre verrouillé refusé avant toute dérivation. Preuves : `vault-backup.test.ts`,
  `tests/e2e/backup.e2e.ts`.
- ✅ **Seules les options exportent** ; seules les options et l'accueil importent. Preuves :
  `tests/unit/messaging/sender-policy.test.ts`, `backup-messages.test.ts`.
- ☐ **Vrai téléchargement, vrai sélecteur de fichiers** : voir « Sauvegarde » dans les points à vérifier à la main.

## Déverrouillage par empreinte (phase 9)

- ✅ **Une seconde copie de la DEK**, chiffrée par une clé tirée du secret PRF de la clé d'accès (HKDF-SHA-256 puis
  AES-256-GCM, clé non extractible), liée au coffre, à la clé d'accès et au sel par les données associées ; rangée à
  part, jamais dans une sauvegarde. Fondement : ADR-0015. Preuves : `tests/unit/core/crypto/prf-key.test.ts`,
  `tests/unit/core/vault/fingerprint-unlock.test.ts`, `tests/unit/infrastructure/fingerprint-storage.test.ts`.
- ✅ **La phrase de passe reste la clé principale** : l'activation et la désactivation l'exigent ; le changement de
  phrase de passe, la création, la restauration et l'effacement du coffre suppriment la copie ; la phrase de passe est
  redemandée au moins tous les 14 jours, et aussi si l'horloge recule. Preuves :
  `tests/unit/core/vault/vault-fingerprint.test.ts`, `tests/e2e/fingerprint.e2e.ts`.
- ✅ **Échecs de l'empreinte comptés avec ceux de la phrase de passe** ; une copie périmée est effacée, sans déclarer
  le coffre corrompu. Preuve : `vault-fingerprint.test.ts`.
- ✅ **Seule la popup déverrouille par empreinte ; seules les options l'activent et la désactivent** ; messages
  bornés. Preuves : `tests/unit/messaging/sender-policy.test.ts`, `fingerprint-messages.test.ts`.
- ✅ **Clé d'accès de l'appareil, vérification de l'utilisateur exigée, PRF obligatoire** : sans PRF, rien n'est
  enregistré. Preuves : `tests/unit/ui/webauthn-prf.test.ts`, `tests/e2e/fingerprint.e2e.ts` (authentificateur
  virtuel, avec et sans PRF).
- ☐ **Vrai capteur d'empreinte** : voir « Empreinte » dans les points à vérifier à la main.

## Rappel de sauvegarde (phase 10)

- ✅ **Rien n'est déchiffré pour connaître l'état** : la fiche du dernier export garde l'empreinte SHA-256 du coffre
  chiffré, comparée à celle du coffre actuel ; l'état se lit coffre verrouillé. Fondement : ADR-0016. Preuves :
  `tests/unit/core/vault/backup-reminder.test.ts`, `tests/unit/infrastructure/backup-reminder-storage.test.ts`.
- ✅ **Une fiche illisible ou d'un autre coffre fait afficher le rappel**, au lieu de le taire. Preuve :
  `backup-reminder.test.ts`.
- ✅ **Toute modification du coffre rend la sauvegarde périmée** (import, suppression, changement de phrase de passe,
  fusion) ; un coffre restauré est à jour ; la fiche est effacée avec le coffre ; un export ou une restauration
  manqués ne notent rien. Preuves : `tests/unit/core/vault/vault-backup-reminder.test.ts`,
  `tests/e2e/backup-reminder.e2e.ts`.
- ✅ **État lisible par la popup et les options seulement**, sans repousser le verrouillage. Preuves :
  `tests/unit/messaging/sender-policy.test.ts`, `backup-status-messages.test.ts`.
- ✅ **Aucune permission de plus** : pas de `downloads`, l'export compte dès que le fichier est remis à la page
  (limite acceptée par l'ADR-0016). Preuve : `tests/unit/manifest.test.ts`.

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
se fait avec un export synthétique ou un compte fictif à clé publique, jamais avec un export qui contient de vrais
comptes.

### Préparer les essais

1. **L'archive de la version, jamais `dist/`** : `dist/` suit le code en cours, et `npm run package` écrase l'archive
   de même nom tant que le numéro de version ne change pas. Vérifier que `release/otp-vault-1.4.0.zip` a l'empreinte
   donnée dans la section « Vérifier le paquet » du [guide](guide-utilisateur.md) ; sinon, la reconstruire comme
   l'indique cette section.
2. **Décompresser l'archive** dans un dossier qui restera en place, hors du dossier du projet : le navigateur y relit
   l'extension à chaque démarrage, et une copie décompressée dans le projet ferait échouer `npm run lint`.
3. **Un profil réservé aux essais**, dans Chrome puis dans Brave, pour ne pas toucher au profil habituel.
4. **Charger le dossier décompressé**, comme l'indique la section « Installer » du guide. La carte de l'extension
   affiche l'ID `bfahknpglpohhfgcgcnaapdnnkgeploh` et la version 1.4.0 ; sinon, ce n'est pas la bonne archive.
5. **Un coffre d'essai** : une phrase de passe d'essai, puis l'image synthétique
   `spikes/out/fixtures/ga-lot-10--net.png` (10 comptes fictifs), importée par l'onglet **Image**. Si elle manque :
   `cd spikes && npm ci && npm run fixtures`. Les points suivants supposent ce coffre.

### Points à cocher

- ☐ **Verrouillage avec la session macOS** (ADR-0001) : coffre déverrouillé, verrouiller l'écran
  (`Ctrl + Cmd + Q`), attendre 20 s, rouvrir la session. Attendu : la popup demande la phrase de passe.
- ☐ **Arrêt naturel du service worker** : coffre déverrouillé, ne plus toucher au navigateur pendant 1 minute, puis
  ouvrir la popup. Attendu : codes affichés sans phrase de passe.
- ☐ **Vraie webcam face à un vrai écran de téléphone** (ADR-0003, ADR-0012) : afficher l'image synthétique sur le
  téléphone (transférée par AirDrop, par exemple), puis la lire avec la caméra de l'assistant. Attendu : 10 comptes
  dans l'aperçu, voyant de la caméra éteint juste après.
- ☐ **Invite d'autorisation de la caméra**, puis refus (ADR-0012) : première utilisation, autoriser ; puis, dans les
  réglages du site de l'extension, bloquer la caméra et réessayer. Attendu : message « Accès à la caméra refusé ».
- ☐ **Photo d'un vrai téléphone** (ADR-0012) : photographier l'image synthétique avec le téléphone, transférer la
  photo sans passer par le cloud, l'importer, puis la supprimer. Attendu : comptes lus pour une photo JPEG ou WebP
  (sur iPhone : Réglages → Appareil photo → Formats → « Le plus compatible ») ; « Image illisible » pour une photo
  HEIC, que Chrome et Brave ne décodent pas (constat de l'ADR-0012).
- ☐ **Export d'un Google Authenticator récent** (ADR-0008, ADR-0012) : mettre Google Authenticator à jour sur le
  téléphone, puis y ajouter à la main un compte fictif « Essai OTP Vault », de clé `GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ`
  (clé publique de la RFC 6238). L'exporter seul, lire son QR avec la caméra de l'assistant, et refuser la suppression
  à la fin de l'export. Attendu : le compte est lu, avec les mêmes codes que sur le téléphone. Le compte fictif peut
  rester sur le téléphone : il resservira à diagnostiquer une prochaine version (ADR-0008).
- ☐ **Raccourci `Alt+Shift+O`** dans Chrome et Brave (ADR-0011). Attendu : la popup s'ouvre ; sinon, choisir un autre
  raccourci dans la page des raccourcis du navigateur.
- ☐ **Rendu de la vraie popup**, en thème clair puis sombre (ADR-0011, ADR-0017) : textes lisibles, rien de coupé ;
  au survol, chaque icône de l'en-tête affiche son nom ; la corbeille d'un compte paraît au survol de sa ligne.
- ☐ **VoiceOver** (ADR-0011) : recherche, déplacement aux flèches et copie annoncés.
- ☐ **Presse-papiers vidé dans la vraie popup** (ADR-0013) : copier un code, attendre 30 s, coller dans un éditeur.
  Attendu : rien n'est collé.
- ☐ **Sauvegarde, avec un vrai téléchargement et un vrai sélecteur de fichiers** (ADR-0014, ADR-0016) : dans Chrome,
  ouvrir la popup, puis exporter une sauvegarde depuis les options ; dans Brave, sur un profil neuf, la restaurer
  depuis l'accueil. Attendu : avant l'export, la popup rappelle d'exporter ; après, le rappel disparaît et les options
  donnent la date du jour ; mêmes comptes, mêmes codes après la restauration, sans rappel dans la popup.
- ☐ **Empreinte, avec un vrai Touch ID** (ADR-0015), dans Chrome puis dans Brave : dans les options, activer
  l'empreinte ; la clé d'accès « OTP Vault » apparaît dans l'app Mots de passe. Verrouiller, puis déverrouiller la
  popup avec l'empreinte. Verrouiller encore, puis annuler la fenêtre de Touch ID. Enfin, changer la phrase de passe
  dans les options. Attendu : codes affichés après l'empreinte ; « Lecture de l'empreinte annulée » et coffre
  verrouillé après l'annulation ; plus de bouton d'empreinte dans la popup après le changement de phrase de passe.
  Désactiver l'empreinte et supprimer la clé d'accès de l'app Mots de passe à la fin de l'essai.
- ☐ **Paquet** : sur une copie propre du commit de la version, `npm run package` deux fois : empreintes identiques,
  égales à celle du guide. L'archive décompressée, chargée comme extension non empaquetée, fonctionne : c'est celle
  de tous les essais ci-dessus.

## Tableau de signature

| Navigateur | Session | Arrêt du worker | Webcam | Invite caméra | Photo | Export récent | Raccourci | Rendu | VoiceOver | Presse-papiers | Sauvegarde | Empreinte | Paquet |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Chrome | | | | | | | | | | | | | |
| Brave | | | | | | | | | | | | | |
