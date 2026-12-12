# ADR-0016 — Rappel de sauvegarde

- **Statut** : acceptée (plan de la phase 10 validé le 2026-12-12)
- **Date** : 2026-12-12
- **Complète** : ADR-0010 (messagerie et droits des pages), ADR-0011 (interfaces), ADR-0014 (sauvegarde chiffrée)

## Contexte

La sauvegarde chiffrée (ADR-0014) ne protège de la perte du coffre (menace T9) que si elle contient tous les comptes.
Rien ne signalait un coffre jamais exporté, ni un coffre modifié depuis le dernier export. Or un compte ajouté après
l'export est perdu avec le navigateur, et après un transfert depuis le téléphone, l'extension peut devenir la seule
copie des comptes.

## Décision

### Fiche de la dernière sauvegarde

À chaque export, le service worker range une fiche sous la clé `backupReminder` de `chrome.storage.local`, à part du
coffre :

| Champ | Contenu |
| --- | --- |
| `format`, `version` | `otp-vault-rappel-sauvegarde`, 1 |
| `vaultId` | identifiant du coffre exporté |
| `vaultDigest` | SHA-256, en base64, du coffre stocké tel qu'il est écrit dans le fichier |
| `exportedAtMs` | date de l'export |

Le coffre est rechiffré sous un IV neuf à chaque écriture : toute modification change son empreinte. L'état se
déduit donc en comparant l'empreinte du coffre actuel à celle de la fiche. Aucune écriture du coffre n'a à prévenir le
rappel, et aucun compteur n'est à tenir à jour.

### États

| État | Quand | Montré |
| --- | --- | --- |
| `aucune` | pas de fiche, fiche d'un autre coffre, ou fiche illisible | absence de sauvegarde |
| `a-jour` | même coffre, même empreinte | date de l'export |
| `perimee` | même coffre, empreinte différente | date de l'export, et la demande d'en exporter une nouvelle |

Une fiche illisible (forme inattendue, empreinte qui n'est pas de 32 octets, date négative ou non entière) vaut
`aucune` : le rappel s'affiche plutôt que de taire un risque. L'état se lit coffre verrouillé, car rien n'est
déchiffré.

### Cycle de vie

- **Export** : la fiche est écrite au moment où le service worker remet le fichier à la page, coffre verrouillé ou
  non.
- **Restauration** sur un navigateur neuf : le coffre restauré est tenu pour à jour, puisque le fichier restauré
  contient les mêmes comptes, sous la même phrase de passe.
- **Effacement** du coffre : la fiche est supprimée. Un nouveau coffre a de toute façon un nouvel identifiant.

### Message et droits (ADR-0010)

Nouveau message `backup/status`, sans contenu, permis à la popup et aux options. C'est une lecture pure : elle ne
repousse pas le verrouillage automatique.

### Interfaces (ADR-0011)

- **Options**, section d'export : « Dernière sauvegarde exportée le 12 décembre 2026 : elle est à jour. » en texte
  discret ; sinon, un avertissement : « Aucune sauvegarde de ce coffre n'a encore été exportée. » ou « Le coffre a
  changé depuis la dernière sauvegarde, exportée le … : exportez-en une nouvelle. ». L'état est lu avec le reste de
  la page, avant son premier affichage, puis relu après chaque export, chaque import d'une sauvegarde et chaque
  changement de phrase de passe.
- **Popup** : en bas, après le bouton d'import, dès qu'il y a au moins un compte et que la sauvegarde n'est pas à
  jour, un avertissement (« Aucune sauvegarde de vos comptes. » ou « Comptes modifiés depuis la dernière
  sauvegarde. ») et un bouton « Exporter » qui ouvre les options. L'état est relu quand le nombre de comptes change.
- **Aucun décalage** : ce qui arrive après le premier affichage ne doit déplacer aucun bouton déjà affiché (voir les
  constats).
- **Fin de l'import** : quand des comptes ont été ajoutés, « Exportez une nouvelle sauvegarde : elle contiendra ces
  comptes. » et un bouton « Exporter une sauvegarde » qui ouvre les options.
- La date est écrite en toutes lettres, dans le fuseau du navigateur.

### Limites acceptées

- **L'export compte dès que le fichier est remis à la page** : un téléchargement annulé, ou un fichier supprimé
  ensuite, n'est pas détecté. Le savoir demanderait la permission `downloads`, refusée.
- **Supprimer un compte rend la sauvegarde périmée**, alors qu'elle contient tous les comptes restants : le rappel
  pèche par excès de prudence.
- **Changer la phrase de passe rend la sauvegarde périmée** : voulu, car l'ancien fichier ne s'ouvre qu'avec
  l'ancienne phrase de passe.
- **La mise à niveau de la dérivation au déverrouillage** réécrit le coffre : la sauvegarde devient périmée, alors que
  l'ancien fichier reste valable. Cela n'arrive qu'après une hausse des paramètres d'Argon2id dans une version future.
- **La date du dernier export est lisible en clair** dans le profil, comme l'existence du coffre. L'empreinte ne
  révèle rien de plus : c'est le hachage d'un texte chiffré déjà présent dans le profil.
- **Pas de réglage pour masquer le rappel** : il disparaît dès qu'une sauvegarde à jour est exportée.

### Refactorisation

- **Ports** : `RecordRepository<T>` décrit une fiche rangée à part du coffre ; `FingerprintRepository` et
  `BackupReminderRepository` en sont des cas. Dans `chrome-storage.ts`, `recordRepository<T>` sert aux deux.
- **Service du coffre** : l'écriture et la création rendent le coffre stocké, pour noter une restauration sans relire
  le stockage.
- **Tests** : les dépôts et la zone de stockage factices sont partagés (`record-fakes.ts`, `memory-storage-area.ts`).
  `fingerprint-storage.test.ts` (phase 9) utilise la zone factice commune au lieu de sa copie, sans changer ses
  assertions.

### Test existant mis à jour

Avec l'accord explicite du responsable du projet, car la spécification change : `sender-policy.test.ts` (table des
droits et liste des messages). Aucun autre test existant n'est touché.

## Preuves

- **De bout en bout, dans Chrome et dans Brave** (7 tests par navigateur) :
  - la popup et les options signalent l'absence de sauvegarde, et le bouton du rappel ouvre les options ;
  - après l'export, les options affichent la date du jour, et le rappel disparaît de la popup ;
  - un import rend la sauvegarde périmée, dans la popup comme dans les options ;
  - une suppression dans la popup y fait revenir le rappel aussitôt ;
  - la fin d'un import par l'assistant propose d'exporter, et son bouton ouvre les options ;
  - aucune erreur dans les pages.
- **Tests unitaires** (28) :
  - fiche : forme, états, autre coffre, effacement, 13 fiches illisibles, empreinte égale au SHA-256 du coffre
    sérialisé ;
  - service : export coffre verrouillé ; sauvegarde périmée après un import, une suppression, un changement de phrase
    de passe, une fusion ; à jour après un verrouillage, une lecture, une fusion sans nouveau compte, une
    restauration ; rien de noté quand l'export ou la restauration échouent ; fiche effacée avec le coffre ;
  - stockage : clé propre, effacement sans toucher au coffre ;
  - messagerie : forme du message, droits des pages, verrouillage non repoussé ;
  - page : date, ligne des options, rappel de la popup.
- **Couverture** : 100 % des nouveaux fichiers.
- **Essai de mutation** : 35 défauts injectés dans la fiche, le service, le stockage, la messagerie, la page et les
  textes, tous détectés. Un seul survivait au premier passage : les deux messages du rappel de la popup pouvaient
  devenir identiques sans qu'un test le voie ; le test de la page compare désormais chacun à son texte exact.
- **Paquet 1.3.0** : reproductible, SHA-256 `5b9583983d72b2f0da34ac8c7029b8ae40f6b80f8552dcd1ddc0681fb9e689f4` ; mêmes
  permissions qu'en 1.2.0 (`storage`, `alarms`, `idle`, `offscreen`, `clipboardWrite`).
- **Ensemble** : `npm run verify` (554 tests unitaires, couverture 99,96 % des lignes) et les 108 tests de bout en
  bout, dans Chrome et Brave, passent.

## Constats de la phase 10

- **Décalage de la page des options corrigé** : le premier jet lisait l'état de la sauvegarde après l'affichage des
  options. Sa ligne apparaissait alors au-dessus du formulaire d'import d'une sauvegarde, et le faisait descendre de
  45 px : un clic donné à cet instant tombait à côté du bouton. Le test de bout en bout de la fusion (phase 8a),
  inchangé, échouait ainsi 3 fois sur 4, dans Chrome comme dans Brave ; un diagnostic a mesuré le décalage et
  l'envoi manqué. Correction dans le code, pas dans le test : l'état est lu avant le premier affichage, et le rappel de
  la popup est placé après le bouton d'import. Ensuite : 12 essais réussis sur 12.
- **Changement de phrase de passe** : la correction relit aussi l'état après ce changement, qui rend la sauvegarde
  périmée ; le premier jet ne le relisait qu'après un export ou un import.

## Conséquences

- **Menace T9** : le risque d'une sauvegarde absente ou ancienne est signalé là où l'utilisateur regarde, la popup.
- Une nouvelle clé de stockage, `backupReminder`. Aucune nouvelle permission, aucun nouveau code d'erreur.
