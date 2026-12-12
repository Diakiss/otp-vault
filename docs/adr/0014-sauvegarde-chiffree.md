# ADR-0014 — Sauvegarde chiffrée : exporter, restaurer, fusionner

- **Statut** : acceptée (plan de la phase 8a validé le 2026-11-25)
- **Date** : 2026-11-25
- **Complète** : ADR-0009 (coffre chiffré), ADR-0010 (messagerie et droits des pages), ADR-0011 (interfaces)

## Contexte

Désinstaller l'extension efface le coffre (menace T9). En v1.0, seul le téléphone permettait de le reconstituer, en
réexportant les comptes : des QR codes qui affichent les secrets en clair (menace T7). Le même geste était nécessaire
pour passer d'un navigateur à l'autre. Le plan initial prévoyait une sauvegarde chiffrée en phase 8.

## Décision

### Format

- **Fichier** : `otp-vault-sauvegarde-AAAA-MM-JJ.json`, à la date locale, en JSON indenté :
  `{ "format": "otp-vault-backup", "version": 1, "vault": … }`.
- **Contenu** : `vault` est le coffre tel qu'il est stocké (ADR-0009). Il est déjà chiffré par Argon2id puis
  AES-256-GCM, noms des comptes compris. Aucune nouvelle cryptographie.
- **Lecture stricte**, avant tout déchiffrement :
  - clés exactes, et `format` constant ;
  - une `version` numérique autre que 1 vient d'une version future (`version-non-prise-en-charge`) ; toute autre
    valeur rend le fichier illisible (`coffre-illisible`) ;
  - puis le coffre, avec les règles du coffre (`parseEnvelope`) : des paramètres d'Argon2id affaiblis sont refusés
    avant toute dérivation.
- **Déchiffrement** : les briques du coffre (`deriveKeyEncryptionKey`, `unwrapDataKey`, `openPayload`), puis chaque
  compte revalidé par `decodePayload`. La phrase de passe encodée, la DEK et le contenu déchiffré sont effacés après
  usage (`backup.ts`).

### Export

- **Message** `backup/export`, réservé aux options.
- **Sans phrase de passe** : le fichier est déjà chiffré, et protégé autant que le coffre stocké dans le profil
  (menace T1). Le coffre peut même être verrouillé : rien de déchiffré ne quitte le service worker.
- **Téléchargement** par un lien `download` vers une URL `blob:` locale, révoquée après 60 s : la permission
  `downloads` n'est pas nécessaire.
- **Rappel à l'écran** : la sauvegarde s'ouvre avec la phrase de passe du moment de l'export. Après un changement de
  phrase de passe, il faut en exporter une nouvelle.

### Fusion dans un coffre existant

- **Message** `backup/import`, depuis les options, coffre ouvert. Un coffre verrouillé est refusé
  (`coffre-verrouille`) avant toute dérivation : inutile de lancer Argon2id (256 Mio) pour rien.
- **Fusion** identique à l'import depuis le téléphone :
  - un secret déjà présent compte comme doublon ;
  - libellés nettoyés, identifiants neufs ;
  - le coffre garde sa propre phrase de passe.
- **Rien n'est écrit** s'il n'y a aucun compte nouveau, ou en cas d'échec (`trop-de-comptes` notamment).

### Restauration sur un navigateur neuf

- **Accueil** : « Restaurer une sauvegarde » à côté de « Créer le coffre ». Même message `backup/import` : sans
  coffre, le service worker restaure au lieu de fusionner.
- **Coffre recréé** avec la phrase de passe de la sauvegarde et ses comptes, en **une seule écriture** :
  - identifiant, sel et DEK neufs ;
  - paramètres d'Argon2id courants.
- **Aucun coffre vide** ne reste si l'écriture échoue.

### Erreurs

- **Aucun nouveau code d'erreur** dans le protocole : le test qui compte les codes ne change pas.
- **Messages propres à un fichier** pour les codes qui le concernent (`src/ui/text/backup-text.ts`) : fichier
  étranger, version future, paramètres refusés, phrase de passe incorrecte, fichier modifié, coffre verrouillé, trop
  de comptes. Les autres codes gardent leur message habituel.
- **Contrôles de la page** avant tout envoi, pour un retour immédiat : taille du fichier (au plus 4 Mio, le double du
  plus long contenu chiffré admis) et JSON valable. Le service worker revérifie tout.

### Pas de limitation des tentatives

Qui détient le fichier peut essayer des phrases de passe hors ligne : une limitation dans le service worker n'y
changerait rien. Celle du coffre reste entière, et un essai raté sur une sauvegarde n'y est pas compté.

### Droits des pages

| Page | Ajout |
| --- | --- |
| options | `backup/export` et `backup/import` |
| onboarding | `backup/import` (restauration) |

La popup et l'assistant d'import n'ont accès à aucun des deux messages.

### Refactorisation

- **Service du coffre**, sans changement de comportement (les 86 tests existants du coffre passent sans
  modification) :
  - la fusion des comptes (`#merge`) est extraite de l'import, et sert aussi à la restauration ;
  - la création accepte un contenu initial ;
  - la détection de la clé de session (`#hasSessionKey`) est partagée avec `status()`.
- **Textes** : `TEXT.import.close` devient `TEXT.common.closeTab`, partagé par la fin de l'import et la fin de la
  restauration.
- **Formulaire commun** : `BackupImportForm` sert à la fusion (options) et à la restauration (accueil).

### Test existant mis à jour

Avec l'accord explicite du responsable du projet, car la spécification change : `sender-policy.test.ts` (table des
droits et liste des messages). Aucun autre test existant n'est touché.

## Preuves

- **De bout en bout, dans Chrome et dans Brave** (trois profils, 5 tests par navigateur) :
  - l'export depuis les options télécharge un fichier valable, où aucun secret (texte, base64, base32, hexadécimal) ni
    libellé n'apparaît en clair ;
  - sur un profil neuf, l'accueil refuse un fichier étranger, un fichier modifié et une mauvaise phrase de passe, sans
    rien créer, et efface la phrase de passe après chaque essai ;
  - il restaure ensuite le fichier : la popup affiche les mêmes comptes, aux codes égaux au calcul de référence, et le
    coffre s'ouvre avec la phrase de passe de la sauvegarde ;
  - la fusion dans un coffre existant affiche « 1 compte ajouté. 1 compte déjà présent, ignoré. », et le coffre garde
    sa phrase de passe ;
  - aucune erreur dans les pages.
- **Tests unitaires** :
  - format : lecture stricte, versions, règles du coffre, clé `__proto__` ;
  - déchiffrement : chaque partie chiffrée modifiée est refusée (propriété), contenu déchiffré mal formé, phrase de
    passe encodée effacée, aller-retour de toute liste de comptes (propriété) ;
  - service : export du coffre tel qu'il est stocké, sans écriture ; restauration en une seule écriture, avec
    identifiant, sel, DEK et paramètres neufs ; fusion ; refus d'un coffre verrouillé avant toute dérivation ; mauvaise
    phrase de passe sans limitation ni écriture ; nombre maximal de comptes ; opérations en file ;
  - messagerie : forme des messages (propriété), droits des pages, verrouillage repoussé seulement après un succès ;
  - page : nom du fichier (propriété), sérialisation, lecture (taille vérifiée avant toute lecture, JSON, marque
    d'ordre des octets), envoi ; textes.
- **Couverture** : 100 % des nouveaux fichiers. Seule la garde défensive de la restauration reste non couverte (voir
  les constats).
- **Essai de mutation** : 44 défauts plausibles, tous détectés (format, déchiffrement, service, gardes, droits des
  pages, routeur, limite de taille, lecture du fichier, textes). Les composants Preact sont prouvés par les tests de
  bout en bout.

## Constats de la phase 8a

- **Restauration rendue atomique** : le premier jet créait un coffre vide puis y importait les comptes, en deux
  écritures. Un échec de la seconde aurait laissé un coffre vide et déverrouillé.
- **Garde défensive inatteignable** : une restauration ne peut pas dépasser 1 000 comptes, puisqu'une sauvegarde
  déchiffrée en compte au plus autant. La garde est gardée : elle empêche d'écrire un coffre qui ne pourrait plus
  être rouvert.
- **Ambiguïté acceptée** : dans un cas extrême, un code d'erreur peut venir du coffre stocké plutôt que du fichier
  (coffre stocké modifié alors qu'il est ouvert). Le message parle alors à tort du fichier. Ce cas suppose déjà un
  accès au profil (menaces T1 et T2).

## Conséquences

- **Menace T9** : risque restant faible, à condition de garder une sauvegarde récente hors du navigateur.
- **Un fichier de sauvegarde est aussi sensible que le coffre** : qui le détient peut tenter une force brute hors
  ligne si la phrase de passe est faible (menace T1, étendue au fichier).
- Aucune nouvelle permission, aucun nouveau fichier livré.
- **Format versionné** : une évolution du coffre (par exemple le déverrouillage biométrique de la phase 8c) passera
  par une version 2, la version 1 restant lisible.
