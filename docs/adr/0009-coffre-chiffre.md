# ADR-0009 — Coffre chiffré

- **Statut** : acceptée (plan de la phase 4 validé le 2026-11-25)
- **Date** : 2026-11-25
- **Complète** : ADR-0001 (le service worker détient la clé), ADR-0002 (Argon2id), ADR-0007 (conventions du domaine)

## Contexte

Le coffre protège les secrets et les libellés des comptes contre le vol de fichiers (menace T1). Il doit rester
déverrouillé entre deux ouvertures de la popup sans que sa clé touche le disque (ADR-0001), et chaque lecture d'un
stockage que d'autres pourraient modifier doit être vérifiée.

## Décision

### Chaîne de clés

| Étape | Contenu |
| --- | --- |
| Phrase de passe | De 14 à 1 024 caractères, mise en forme NFC, jamais rognée ; un demi-codet isolé est refusé |
| KEK | Argon2id (ADR-0002) sur la phrase et un sel de 16 octets ; importée non extractible, jamais stockée |
| DEK | 32 octets aléatoires, chiffrés par la KEK (AES-256-GCM) |
| Contenu | `{ revision, accounts[] }` en JSON, secrets et libellés compris, chiffré par la DEK (AES-256-GCM) |

- Aucune empreinte de la phrase de passe n'est stockée : si la DEK ne se déchiffre pas, la phrase est incorrecte.
- Un IV aléatoire de 12 octets à chaque chiffrement ; une étiquette d'authentification de 128 bits.
- Données associées de chaque partie chiffrée : l'en-tête sous forme canonique (format, version, identifiant,
  paramètres, sel), suivi du nom de la partie. Modifier un champ de l'en-tête fait échouer le déchiffrement, et une
  partie ne peut pas prendre la place de l'autre.

### Enveloppe stockée

Format du plan initial (§ 3), relu strictement à chaque usage : clés exactes, version 1, identifiant UUID v4,
paramètres dans les bornes de l'ADR-0002, tailles exactes (sel de 16 octets, IV de 12, DEK chiffrée de 48) et
contenu de 2 Mio au plus. Erreurs : `coffre-illisible` pour un format ou une structure inattendus,
`version-non-prise-en-charge` pour une autre version, `parametres-de-derivation-refuses` hors des bornes.

### Opérations (`VaultService`)

- Création, déverrouillage, verrouillage, codes, import, suppression d'un compte, changement de phrase, effacement.
- Une seule écriture de l'enveloppe par opération. Les opérations passent en file : deux imports simultanés ne se
  perdent pas, et un verrouillage demandé pendant un déverrouillage prend effet après lui.
- Clé de session : `chrome.storage.session` ne garde que du JSON. La DEK y est donc stockée en base64 (ADR-0001,
  menace T2), puis réimportée non extractible à chaque usage. Si elle ne déchiffre plus le contenu, le coffre est
  reverrouillé.
- Changement de phrase : nouveau sel et nouvelle DEK, puis rechiffrement complet. La phrase actuelle est exigée,
  sous la limitation des tentatives.
- Mise à niveau (ADR-0002) : un coffre aux paramètres dominés par les paramètres courants est réenveloppé au
  déverrouillage suivant, avec la même DEK.
- Import : un secret déjà présent est compté comme doublon ; au-delà de 1 000 comptes, l'import est refusé.
- Le contenu est revalidé à chaque lecture avec les règles des phases 2 et 3, et ses libellés sont renettoyés.
- L'interface ne reçoit que `{ id, issuer, account, code, validFromMs, expiresAtMs }` : jamais un secret.

### Limitation des tentatives et verrouillage

| Règle | Valeur |
| --- | --- |
| Attente | Aucune pour les 4 premiers échecs, 30 s au 5e, puis doublée à chaque échec, 1 h au plus |
| Conservation | Stockage durable : un redémarrage ne la remet pas à zéro ; une valeur illisible vaut « aucun échec » |
| Horloge reculée | Jamais plus d'une heure d'attente |
| Verrouillage | 5 min d'inactivité par défaut (de 1 à 60), session de l'ordinateur verrouillée, ou horloge revenue en arrière |

### Ports

`VaultRepository`, `SessionKeyStore`, `ThrottleRepository` et `Clock` décrivent ce que la phase 5 branchera sur
les API `chrome.*`. L'aléa (`RandomSource`) et la dérivation (`KeyDerivation`) sont injectés aussi. Toute valeur
lue est `unknown`, puis revalidée.

### Mémoire

KEK, DEK, phrase de passe et contenu déchiffré sont des `Uint8Array` remis à zéro après usage. Limites connues :
la DEK en base64 dans la session, le texte JSON du contenu et la mémoire WebAssembly d'Argon2id sont des copies que
le code ne peut pas effacer (menace T2).

## Preuves

- Argon2id : les 8 vecteurs de l'implémentation de référence passent, dont un à 256 Mio. L'Argon2 de Node
  (OpenSSL 3.5), validé par le vecteur de la RFC 9106, donne les mêmes clés sur 30 jeux de paramètres aléatoires.
- AES-256-GCM : cas de test 15 et 16 de la spécification GCM, repris d'OpenSSL.
- Critères du plan initial :
  - les comptes chiffrés se déchiffrent à l'identique ;
  - une mauvaise phrase de passe est refusée ;
  - la modification de chacun des neuf champs de l'enveloppe est détectée, comme celle de n'importe quel bit
    chiffré ou du sel (fuzzing) ;
  - des paramètres hors bornes sont refusés ;
  - la DEK est renouvelée au changement de phrase, et l'ancienne ne lit plus le nouveau contenu.
- Limitation des tentatives, verrouillage et mise à niveau sont testés avec une horloge simulée. Un coffre complet
  est créé, refusé à une mauvaise phrase, puis rouvert avec le vrai Argon2id aux paramètres plancher.
- Couverture de 100 % des nouveaux fichiers. Essai de mutation : 24 défauts plausibles, tous détectés.

## Constats de la phase 4

- **hash-wasm refuse une phrase de passe vide** : le test différentiel l'a révélé. C'est sans conséquence, puisque
  le domaine exige 14 caractères, mais ce comportement est désormais testé.
- **Essai de mutation** : la règle de mise à niveau pouvait ignorer les itérations sans qu'aucun test échoue. Le
  cas manquant, « moins de mémoire mais plus d'itérations », est désormais testé.
- **URL dans hash-wasm** : son en-tête de licence cite `https://www.npmjs.com/package/hash-wasm`, sans aucune
  requête. esbuild le reportera en fin de fichier : quand le service worker embarquera hash-wasm (phase 5), le
  contrôle des fichiers livrés devra autoriser cette valeur exacte, comme les espaces de noms XML de Preact.
- **gitleaks** : la clé publique des vecteurs de test AES-GCM est exemptée par sa valeur exacte.

## Conséquences

- Phase 5 : adaptateurs `chrome.storage.local` et `chrome.storage.session`, horloge système, alarmes et
  inactivité qui appliquent `lock-policy`, messagerie vers `VaultService`.
- hash-wasm 4.13.0 devient la deuxième dépendance d'exécution, sans dépendance transitive.
