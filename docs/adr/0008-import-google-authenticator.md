# ADR-0008 — Analyse des imports Google Authenticator

- **Statut** : acceptée (plan de la phase 3 validé le 2026-11-25)
- **Date** : 2026-11-25
- **Complète** : ADR-0007 (conventions du domaine) ; ADR-0003 (décodage des QR, en phase 6)

## Contexte

Les comptes arrivent par le texte d'un QR code ou par un lien collé, sous deux formats :

- `otpauth-migration://offline?data=…` : l'export « Transférer des comptes » de Google Authenticator, un message
  protobuf en base64, non documenté par Google, parfois réparti sur plusieurs QR ;
- `otpauth://totp/…` : un seul compte, au format « Key URI » de Google.

Ces textes peuvent être hostiles (QR piégé, menace T5 du modèle de menaces) : toute lecture doit être bornée, et
aucune entrée ne doit provoquer d'exception.

## Décision

### Deux niveaux d'erreur

- `ImportError` : le lien entier est refusé, pour sa structure, son encodage ou son format. Exemples :
  `lien-non-reconnu`, `base64-invalide`, `message-tronque`, `version-non-prise-en-charge`, `lot-invalide`.
- `AccountRejection` : un compte d'un lien valide n'est pas importable, et l'aperçu l'affiche avec son motif :
  `hotp-non-pris-en-charge`, `type-inconnu`, ou un code des règles d'un compte (ADR-0007).

### Limites

| Élément | Limite | Raison |
| --- | --- | --- |
| Lien | 8 Kio | Un QR code contient au plus 2 953 octets |
| Message protobuf | 8 Kio | Même raison, après décodage du base64 |
| Entier variable | 10 octets, 64 bits | Maximum du format |
| Numéro de champ | 1 à 2^29 − 1 | Maximum du format |
| Comptes par QR | 100 | Google en place une dizaine |
| QR par lot | 100 | Soit 10 000 comptes au plus |
| Libellé | 100 caractères, puis « … » | Le compte reste importable |

### Lecture des formats

- Lecteur protobuf écrit à la main (`protobufjs` génère du code par `Function`, interdit par la CSP) : groupes
  (types 3 et 4) et types inexistants (6 et 7) refusés, champs inconnus ignorés, dernière occurrence d'un champ
  simple retenue, comme le prévoit protobuf.
- Champ connu de mauvaise nature (un secret codé comme un entier, par exemple) : QR refusé (`champ-mal-type`).
- Textes en UTF-8 strict : une séquence invalide refuse le QR au lieu d'être remplacée en silence.
- Valeurs « non précisées » (0) : SHA-1, 6 chiffres et TOTP, comme Google. Les valeurs inconnues sont transmises
  telles quelles, et les règles du compte les refusent.
- Version 1 du format seulement ; lot de 1 à 100 QR, rang inférieur à la taille ; période de 30 s pour un export,
  qui ne la contient pas.
- Liens lus à la main : `+` reste un `+` (RFC 3986), alors que `URLSearchParams` en ferait une espace et
  corromprait le base64. Un paramètre en double est refusé, car ambigu.
- `otpauth://` : algorithme et type comparés en minuscules ASCII seulement ; le paramètre `issuer` l'emporte sur
  le préfixe du libellé.
- `parseImportLink` reconnaît le format et retire les espaces qui entourent souvent un lien collé.

### Libellés

- Supprimés : caractères de contrôle (Cc), de mise en forme invisibles (Cf : largeur nulle, inversion du sens
  d'écriture, BOM), demi-codets, usage privé, caractères non attribués et « lettres » vides. Tabulations et sauts
  de ligne deviennent des espaces, les espaces sont regroupées, puis le texte est mis en forme NFC.
- L'affichage reste en texte brut (Preact, Trusted Types) : ce nettoyage vise l'usurpation visuelle, pas
  l'injection de code.
- L'émetteur manquant est déduit d'un nom « Émetteur:compte ». Le préfixe est retiré s'il répète l'émetteur, et
  conservé sinon : une différence peut signaler une usurpation.

### Exports en plusieurs QR

État immuable : un QR d'un autre export (identifiant ou taille différents) est refusé, un QR déjà lu est ignoré,
et les comptes sont restitués dans l'ordre des QR.

## Preuves

- Cinq exports réels de Google Authenticator, faits avec un compte de démonstration dont la clé est publique
  (article du blog Raspberry Pi, repris du projet open source scito/extract_otp_secrets). Les valeurs attendues
  viennent d'un décodeur Python indépendant. Cas couverts : émetteur présent ou absent, deux comptes dans un QR,
  compte HOTP, nom accentué, identifiant de lot négatif.
- L'exemple de la documentation « Key Uri Format » de Google.
- Fuzzing (fast-check) : aucune exception sur des octets ou des textes quelconques, ni sur des exports altérés
  (bit inversé, troncature, octet ajouté).
- Allers-retours : comptes inventés, encodés puis relus à l'identique (export, lien `otpauth://`, lots lus dans le
  désordre et en double).
- Couverture : 100 % des lignes et des fonctions ; les deux seules branches non couvertes sont inatteignables par
  construction.
- Essai de mutation : 18 défauts plausibles, introduits un à un dans le code, sont tous détectés.

## Constats de la phase 3

- **Identifiant de lot négatif** : Google Authenticator code `batch_id` comme un entier signé, et un négatif
  occupe alors 10 octets. Le lecteur garde les 32 bits de poids faible.
- **Rang 0 écrit** : l'export écrit `batch_index = 0`, que protobuf 3 omettrait. Le lecteur accepte les deux formes.
- **Caractères invisibles dans le code source** : en écrivant les tests du nettoyage des libellés, des caractères
  d'inversion du sens d'écriture (U+202A à U+202E, U+2066 à U+2069) et de largeur nulle se sont glissés à l'état
  brut dans les sources, à la place de leurs séquences d'échappement. Le test base32 et l'ADR-0007 de la phase 2
  contenaient de même un signe kelvin brut. Le code semblait juste et les tests passaient. D'où le contrôle
  `npm run check:sources`, appelé par `verify`, la CI et le contrôle avant commit : il refuse tout caractère
  invisible, de contrôle ou d'inversion du sens d'écriture dans les fichiers texte du dépôt (« Trojan Source »,
  CVE-2021-42574). Les sosies visibles, comme le signe kelvin, restent l'affaire de la relecture.
- **Casse ASCII** : pour le vocabulaire du format (`sha1`, `totp`…), `toLowerCase` reste sans danger ; c'est
  `toUpperCase` qui ferait passer « ſha1 » pour « SHA1 ». Comparer en minuscules ASCII règle la question.
- **gitleaks** : la règle générique signale la clé du compte de démonstration des tests (`DEMO_KEY_HEX`). Publique,
  elle est exemptée par sa valeur exacte dans `.gitleaks.toml`, comme la clé publique du manifest. Renommer la
  constante pour échapper à l'outil aurait faussé le contrôle.

## Conséquences

- Le décodeur QR (zxing-wasm) et les images PNG de test arrivent en phase 6, avec la page d'import, qui est leur
  seule utilisatrice. Il en va de même pour l'exception d'URL jsDelivr du contrôle des fichiers livrés, que
  l'ADR-0006 annonçait pour la phase 3.
- Les doublons (même secret) seront détectés par le service worker, qui connaît le coffre (phases 4 et 5).
- L'aperçu de l'import (phase 6) affichera les comptes refusés avec leur motif, sans jamais leur secret.
