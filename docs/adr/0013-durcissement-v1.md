# ADR-0013 — Durcissement de la v1.0 : presse-papiers, icônes, paquet reproductible

- **Statut** : acceptée (plan de la phase 7 validé le 2026-11-25)
- **Date** : 2026-11-25
- **Complète** : ADR-0001 (permissions), ADR-0006 (fichiers livrés), ADR-0010 (messagerie), ADR-0011 (interfaces)

## Contexte

Les phases 1 à 6 ont livré toutes les fonctions de la v1.0. Le plan initial réservait à la phase 7 le durcissement
et la documentation :
- effacer le presse-papiers après une copie (menace T4) ;
- analyser le paquet livré ;
- passer une revue de sécurité sur liste de contrôle ;
- rédiger le modèle de menaces et le guide d'utilisation ;
- marquer la v1.0 d'un tag portant l'empreinte du paquet.

## Décision

### Effacement du presse-papiers

- **Déroulement** :
  1. Après une copie, la popup envoie `clipboard/copied`. Ce message ne contient rien : le code copié n'est jamais
     transmis au service worker. Seule la popup a le droit de l'envoyer.
  2. Le service worker (`ClipboardGuard`) programme l'alarme `effacement-presse-papiers` 30 s plus tard. Une nouvelle
     copie remplace l'échéance.
  3. À l'échéance, si l'option est toujours active, le service worker ouvre un document hors écran (raison
     `CLIPBOARD`) et lui demande de vider le presse-papiers. Il attend sa confirmation, puis le referme, y compris en
     cas d'échec.
- **Document hors écran** :
  - il n'obéit qu'au service worker de l'extension (identifiant et adresse de `service-worker.js`) ;
  - il ne lit jamais le presse-papiers : la commande « copier » y place un texte vide. Sans focus, c'est la seule
    écriture possible.
- **Permissions** : `offscreen` et `clipboardWrite`, sans avertissement à l'installation. Un essai jetable l'a montré :
  sans `clipboardWrite`, Chrome refuse la commande et le presse-papiers reste inchangé.
- **Effacement inconditionnel** : vérifier que le presse-papiers contient encore le code exigerait `clipboardRead`.
  Cette permission déclenche un avertissement et permettrait de lire tout ce qui est copié : elle est refusée. En
  contrepartie, ce qui est copié dans les 30 s est effacé aussi.
- **Réglage** : `clearClipboard`, facultatif et actif par défaut, vérifié à la copie puis à l'échéance. Copier ne
  repousse toujours pas le verrouillage (ADR-0011).
- **Alarmes** : un adaptateur générique (`alarmScheduler`) sert les deux alarmes ; celle du verrouillage ne change
  pas.

### Icônes

Un cadenas blanc sur un carré arrondi bleu, dessiné par du code avec un suréchantillonnage de 4 × 4. Il est produit à
la construction en 16, 32, 48 et 128 px (PNG RGBA). Le dépôt ne contient aucune image.

### Paquet reproductible

- **`npm run package`** :
  - exige la même version dans `package.json` et le manifest ;
  - construit l'extension, puis passe le contrôle des fichiers livrés ;
  - écrit `release/otp-vault-<version>.zip` et `release/SHA256SUMS`.
- **Zip déterministe** : fichiers triés, stockés sans compression, datés du 1er janvier 1980, noms en UTF-8, aucun
  attribut propre à la machine.
- **Aucune compression, ni dans le zip ni dans les PNG** : leurs octets ne dépendent pas de la version de zlib
  embarquée dans Node. Les dépendances étant verrouillées, la même version du code donne la même empreinte sur
  n'importe quelle machine.
- **Limites** : au-delà de celles du format zip simple (65 535 fichiers, 4 Gio), Buffer refuse d'écrire. Une archive
  n'est jamais tronquée en silence.

### Fichiers livrés

La liste exacte des fichiers de `dist/` est déclarée une seule fois (`scripts/lib/build-layout.ts`), pour la
construction comme pour le contrôle. Un fichier manquant ou en trop fait échouer `npm run check:bundle` : tout nouveau
fichier livré passe par une revue.

### Version 1.0.0

- La version passe à 1.0.0 dans `package.json` et le manifest.
- **Tag** : `v1.0.0`, annoté avec l'empreinte SHA-256 du paquet. Il n'est posé qu'à la demande du responsable du
  projet, une fois cochés les points manuels de la liste de contrôle.

### Documentation

- `docs/modele-de-menaces.md` : menaces T1 à T10, protections en place et risques restants.
- `docs/guide-utilisateur.md` : installation, import, usage quotidien, options, dépannage et bonnes pratiques.
- `docs/liste-de-controle-securite.md` : revue de sécurité, avec une preuve pour chaque point.
- `SECURITY.md` : signalement d'une faille et périmètre.

### Tests existants mis à jour

Avec l'accord explicite du responsable du projet, car la spécification change :

- `manifest.test.ts` : liste des permissions autorisées ;
- `sender-policy.test.ts` : nouvelle sorte de message, permise à la popup ;
- `router.test.ts` et `router-pages.test.ts` : nouvelle dépendance du routeur dans leur préparation, sans aucune
  assertion modifiée.

## Preuves

- **De bout en bout, dans Chrome et dans Brave** (4 tests par navigateur) :
  - après une copie dans la popup, l'alarme tombe 30 s plus tard ;
  - le presse-papiers est vidé à ce moment, pas avant, et le document hors écran est refermé ;
  - option désactivée, aucun effacement n'est programmé ;
  - chaque icône du manifest est servie en PNG par l'extension ;
  - aucune erreur dans les pages.
- **Suite de bout en bout complète** : 74 tests sur 74.
- **Tests unitaires** :
  - logique de l'effacement, avec une horloge simulée ;
  - protocole du document hors écran : expéditeur, demande, confirmation ;
  - adaptateurs : création, réutilisation et fermeture du document, même en cas d'échec ;
  - réglage `clearClipboard` ; message de copie sans aucun contenu ;
  - PNG relu par zlib (propriété sur des données jusqu'à 200 Ko) ;
  - icône ; zip relu par son répertoire central, et mêmes octets quel que soit l'ordre des fichiers (propriété) ;
  - liste des fichiers livrés.
- **Paquet** : `npm run package`, exécuté deux fois, donne la même empreinte ; `unzip` lit l'archive.
- Couverture de 100 % des nouveaux fichiers. Essai de mutation : 33 défauts plausibles, tous détectés.

## Constats de la phase 7

- **`clipboardWrite` est indispensable** : vérifié par un essai jetable avant toute écriture de code.
- **Troncature silencieuse évitée** : le premier jet du zip écrivait les tailles avec `value >>> 0`, ce qui aurait
  tronqué en silence toute taille de plus de 4 Gio. Buffer refuse désormais ces valeurs.
- **Branches mortes de l'icône** : des replis `?? 0` imposés par le typage en créaient. L'accumulation est réécrite,
  et l'empreinte du paquet n'a pas changé : les pixels sont identiques.

## À confirmer manuellement

Ce sont les points ☐ de la [liste de contrôle](../liste-de-controle-securite.md) :
- verrouillage avec la session macOS ;
- arrêt naturel du service worker ;
- vraie webcam, invite de la caméra, capture HEIC ;
- raccourci clavier, rendu de la popup, VoiceOver ;
- presse-papiers vidé dans la vraie popup ;
- paquet décompressé puis chargé.

## Conséquences

- La v1.0 est complète. La phase 8, facultative, reste ouverte : déverrouillage biométrique (WebAuthn PRF),
  sauvegarde chiffrée, scan d'un QR dans l'onglet, HOTP, suggestion de comptes selon le site, publication sur un store.
- Toute nouvelle permission (test du manifest) et tout nouveau fichier livré (liste des fichiers) passent désormais
  par une revue explicite.
