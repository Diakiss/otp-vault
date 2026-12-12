# ADR-0015 — Déverrouillage par empreinte : WebAuthn et PRF

- **Statut** : acceptée (plan de la phase 9 validé le 2026-12-12)
- **Date** : 2026-12-12
- **Complète** : ADR-0001 (seul détenteur de la clé), ADR-0004 (identifiant fixe), ADR-0009 (coffre chiffré),
  ADR-0010 (messagerie et droits des pages), ADR-0011 (interfaces), ADR-0014 (sauvegarde chiffrée)

## Contexte

Le coffre ne s'ouvre qu'avec la phrase de passe (ADR-0009). Demande : l'ouvrir aussi avec l'empreinte digitale
(Touch ID), sans renoncer à la phrase de passe. Une extension n'a aucun accès direct au capteur : la seule voie est
WebAuthn, avec une clé d'accès (passkey) de la plateforme.

Une simple vérification d'empreinte ne suffit pas : pour que le service worker rouvre le coffre sans phrase de passe,
la clé de données (DEK) devrait alors être lisible sans aucun secret, et l'empreinte ne serait qu'un bouton décoratif.
Il faut un secret que l'authentificateur ne livre qu'après l'empreinte : c'est l'extension PRF de WebAuthn, qui
renvoie 32 octets toujours identiques pour une même clé d'accès et un même sel.

## Essai de faisabilité (2026-12-12)

Extension jetable, hors du dépôt, dans Chrome 158 et Brave 158 sous macOS 27.2, sur des profils temporaires :

- **Authentificateur virtuel** (protocole de débogage, sans fenêtre) : une page de l'extension crée une clé d'accès
  et lit le secret PRF ; origine `chrome-extension://<identifiant>`, sans RP ID à fournir. Le secret fait
  32 octets et reste identique d'une lecture à l'autre. Sans PRF, l'absence est détectée (`prf.enabled` faux, aucun
  secret).
- **Vrai Touch ID** : la clé d'accès, vérifiée par l'empreinte, est rangée dans le trousseau iCloud (AAGUID
  `fbfc3007-154e-4ecc-8c0b-6e020557d7bd`) et synchronisée (indicateurs BE et BS). Le secret PRF est identique sur
  trois lectures, dont une depuis la popup, qui reste ouverte pendant la demande d'empreinte.

## Décision

### Principe

- **Clé d'accès de la plateforme** : `authenticatorAttachment: "platform"`, `userVerification: "required"`, RP ID
  par défaut, donc l'identifiant fixe de l'extension (ADR-0004). Son identifiant d'utilisateur est celui du coffre :
  réactiver l'empreinte remplace la clé d'accès de ce coffre au lieu d'en ajouter une, et Chrome et Brave, qui ont
  chacun leur coffre, gardent chacun la leur.
- **PRF obligatoire** : sans secret PRF, la page refuse l'activation (`empreinte-non-prise-en-charge`). Aucune
  variante sans secret.
- **Seconde copie de la DEK** : secret PRF de 32 octets, puis HKDF-SHA-256 (sel vide, information
  `otp-vault/empreinte/v1`), qui donne une clé AES-256-GCM non extractible. Elle chiffre la DEK ; les données
  associées lient le format, la version, l'identifiant du coffre, celui de la clé d'accès et le sel PRF.
- **Sel PRF** : 32 octets aléatoires tirés par la page à l'activation, conservés avec la copie chiffrée.
- **Seul détenteur de la clé** (ADR-0001) : WebAuthn n'existe pas dans un service worker. La popup et les options
  appellent `navigator.credentials`, puis transmettent le secret PRF au service worker, comme elles transmettent la
  phrase de passe ; le service worker l'efface après usage, et les pages ne le gardent pas.

### Stockage

- **Clé `fingerprintUnlock`** de `chrome.storage.local`, à part du coffre :
  `{ "format": "otp-vault-empreinte", "version": 1, "vaultId", "credentialId", "prfSalt",
  "wrappedDek": { "iv", "ciphertext" }, "passphraseCheckedAtMs" }`, octets en base64.
- **Lecture stricte** : clés exactes, longueurs bornées. Une valeur illisible, ou celle d'un autre coffre, vaut une
  empreinte inactive ; elle est effacée au premier essai de déverrouillage.
- **Ni dans l'enveloppe du coffre ni dans les sauvegardes** : l'ADR-0014 ne change pas, et la version 1.1.0 ignore
  cette clé.

### Règles

- **La phrase de passe reste la clé principale** : l'empreinte ne fait que déverrouiller. Création du coffre,
  changement de phrase, activation et désactivation de l'empreinte demandent la phrase de passe ; l'effacement s'en
  passe toujours (ADR-0010), pour qu'une phrase oubliée ne bloque pas l'extension.
- **Copie périmée** : si la DEK rendue par l'empreinte n'ouvre pas le coffre, la copie est effacée et l'empreinte
  devient inactive ; le coffre, lui, n'est pas déclaré corrompu.
- **Au moins tous les 14 jours** : au-delà, l'empreinte est refusée (`phrase-de-passe-requise`) jusqu'au prochain
  déverrouillage par la phrase de passe. Une horloge qui recule produit le même refus. C'est une règle d'usage, pour
  ne pas oublier une phrase de passe irrécupérable, pas une frontière de sécurité : un logiciel capable d'écrire dans
  le stockage de l'extension peut déjà bien davantage (menace T2).
- **Désactivation d'office** : changement de phrase de passe (nouvelle DEK), création ou restauration d'un coffre,
  effacement.
- **Échecs** : un secret qui n'ouvre pas la DEK compte comme un échec de la limitation des tentatives (ADR-0009),
  partagée avec la phrase de passe.

### Messages et droits (ADR-0010)

| Message | Contenu | Pages |
| --- | --- | --- |
| `fingerprint/status` | aucun | popup, options |
| `vault/unlock-fingerprint` | `prfSecret` | popup |
| `fingerprint/enable` | `passphrase`, `credentialId`, `prfSalt`, `prfSecret` | options |
| `fingerprint/disable` | `passphrase` | options |

Nouveaux codes d'erreur du service worker : `empreinte-inactive`, `empreinte-refusee`, `phrase-de-passe-requise`.
Les erreurs de WebAuthn restent dans la page : `empreinte-annulee`, `empreinte-non-prise-en-charge`,
`empreinte-indisponible`.

### Interfaces (ADR-0011)

- **Options** : section « Déverrouillage par empreinte », avec l'état, l'activation et la désactivation, chacune
  sous la phrase de passe.
- **Popup** : bouton « Déverrouiller avec l'empreinte » au-dessus de la phrase de passe, quand l'empreinte est active
  et que la phrase de passe n'est pas redemandée ; sinon, la phrase de passe seule, avec la raison. Le libellé ne nomme
  pas Touch ID : Windows Hello, ou tout autre authentificateur intégré à l'appareil, tient le même rôle.
- **Après un changement de phrase de passe**, la section des options est relue : elle montre l'empreinte désactivée.

## Menaces

- **Clé d'accès synchronisée** par le trousseau iCloud sur les appareils Apple de l'utilisateur : seule, elle n'ouvre
  rien. Il faut aussi la copie chiffrée de la DEK, qui reste dans le stockage de ce navigateur et ne va pas dans les
  sauvegardes.
- **Logiciel malveillant sur l'ordinateur** (T2) : inchangé, il peut déjà lire la session déverrouillée. L'empreinte
  réduit même la saisie de la phrase de passe, donc son exposition à un enregistreur de frappe.
- **Doigt contraint** : la règle des 14 jours n'y change rien. Qui craint ce risque n'active pas l'empreinte.
- **Mot de passe de la session** : macOS accepte, à la place du doigt, le mot de passe de la session (Windows Hello,
  le code PIN). Qui le connaît et a la main sur la session ouverte peut déverrouiller le coffre, tant que la phrase
  de passe n'est pas redemandée. Le guide le dit, à côté du doigt contraint.

## Preuves

- **Essai de faisabilité** (2026-12-12, voir plus haut) : vrai Touch ID dans Chrome et Brave, secret PRF de 32 octets
  stable d'un essai à l'autre, popup intacte pendant la fenêtre du système.
- **Tests unitaires** : dérivation recoupée avec `hkdfSync` de Node et clé non extractible
  (`tests/unit/core/crypto/prf-key.test.ts`) ; lecture stricte, données associées, règle des 14 jours et horloge qui
  recule (`tests/unit/core/vault/fingerprint-unlock.test.ts`) ; intégration au coffre : phrase de passe exigée,
  échecs comptés avec ceux de la phrase de passe, copie retirée au changement de phrase de passe, à la création, à la
  restauration et à l'effacement, copie périmée effacée sans déclarer le coffre corrompu
  (`tests/unit/core/vault/vault-fingerprint.test.ts`) ; messages bornés, droits des pages et verrouillage automatique
  programmé après un déverrouillage par empreinte (`tests/unit/messaging/fingerprint-messages.test.ts`,
  `sender-policy.test.ts`) ; stockage à part (`tests/unit/infrastructure/fingerprint-storage.test.ts`) ; options de
  WebAuthn, traduction des erreurs et effacement du secret (`tests/unit/ui/webauthn-prf.test.ts`) ; choix de
  l'interface et textes (`fingerprint-view.test.ts`, `fingerprint-text.test.ts`). Suite complète : 526 tests,
  couverture de 99,96 % des lignes et 99,64 % des branches ; 100 % des lignes des nouveaux fichiers.
- **Tests de bout en bout** (`tests/e2e/fingerprint.e2e.ts`), dans Chrome et Brave, avec l'authentificateur virtuel
  du protocole DevTools : activation dans les options, déverrouillage de la popup aux codes justes, désactivation au
  changement de phrase de passe, refus d'un authentificateur sans PRF. Suite complète : 94 tests.
- **Essai de mutation** : 44 défauts injectés dans les fichiers de la phase 9, tous détectés. Trois survivaient au
  premier passage : deux lacunes des tests de lecture stricte (identifiant de coffre mal formé, date `NaN` qui aurait
  échappé à la règle des 14 jours), comblées ; un défaut équivalent (sel HKDF vide remplacé par 32 octets nuls : HMAC
  complète sa clé par des zéros, la clé dérivée est la même), remplacé par un sel réellement différent, détecté.
- **Paquet 1.2.0** : reproductible, SHA-256 `0735962173d9cf30e99bd843c59e9ae29e7f4c5bfd8db8bd545f7bbd697dfe5a` ; mêmes
  permissions qu'avant ; gitleaks sans fuite ; `npm audit` sans vulnérabilité en production.
- **À la main** : vrai Touch ID dans Chrome et Brave, d'après la liste de contrôle.

## Conséquences

- Aucune nouvelle permission, aucune nouvelle dépendance.
- Clé d'accès supprimée de l'app Mots de passe : l'empreinte échoue dans la page ; la phrase de passe ouvre le coffre,
  puis l'empreinte se désactive dans les options.
- Edge n'a pas été essayé ; les tests de bout en bout couvrent Chrome et Brave.
- Version 1.2.0.
