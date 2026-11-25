# ADR-0010 — Service worker et messagerie

- **Statut** : acceptée (plan de la phase 5 validé le 2026-11-25)
- **Date** : 2026-11-25
- **Complète** : ADR-0001 (le service worker détient la clé, messagerie externe fermée), ADR-0009 (coffre chiffré)

## Contexte

Le coffre de la phase 4 n'était branché à rien. Il s'installe ici dans le service worker, seul contexte qui manipule
les clés (ADR-0001), derrière une messagerie ouverte aux seules pages de l'extension. Le navigateur arrête le service
worker après environ 30 s d'inactivité : tout l'état vit donc dans `chrome.storage`, aucun dans des variables.

## Décision

### Assemblage et stockage

`src/background/service-worker.ts` assemble les adaptateurs (`src/infrastructure/`), le coffre, le verrouillage
automatique et le routeur. Ses écouteurs sont enregistrés au premier niveau ; il n'écoute aucun message externe
(`onMessageExternal`, `onConnectExternal`). Permissions : `storage`, `alarms` et `idle`, validées par l'ADR-0001.

| Clé | Zone | Contenu |
| --- | --- | --- |
| `vault` | `local` | Enveloppe chiffrée (ADR-0009) |
| `unlockThrottle` | `local` | Échecs de déverrouillage |
| `settings` | `local` | Réglages : `{ inactivityMinutes }` |
| `dataKey` | `session` | DEK en base64, tant que le coffre est déverrouillé |
| `lastActivity` | `session` | Heure de la dernière action de l'utilisateur |

`chrome.storage.session` reste en mémoire vive : elle survit à l'arrêt du service worker et se vide au redémarrage du
navigateur. Son niveau d'accès, `TRUSTED_CONTEXTS`, est la valeur par défaut, rendue explicite.

### Contrôles du routeur

1. **Expéditeur** : `sender.id`, `sender.origin` et le début de `sender.url` doivent désigner l'extension elle-même.
   Une autre extension, une page web ou un script de contenu reçoit `expediteur-refuse`, avant toute lecture du
   message.
2. **Forme du message** : clés exactes, types attendus et longueurs bornées. Les bornes sont larges et n'écartent
   que les messages démesurés : phrase de passe de 4 096 caractères au plus, libellés de 1 024, secret de 256, de 1
   à 1 000 comptes, identifiant de 32 chiffres hexadécimaux. Tout écart donne `message-invalide`.
3. **Droits de la page** : `page-non-autorisee` hors du tableau ci-dessous. Les droits dépendent de la sorte de
   message : ils sont donc vérifiés après la forme, alors que le plan les citait avant. Dans les deux cas, le coffre
   n'est appelé qu'une fois les trois contrôles passés.
4. **Appel du coffre** : toute exception devient `erreur-interne`, sans aucun détail.

Les adresses sont comparées comme des chaînes, requête et fragment ignorés : hors du navigateur, `new URL()` donne
une origine opaque au schéma `chrome-extension`.

| Page | Actions permises |
| --- | --- |
| `popup.html` | état, déverrouillage, verrouillage, liste des codes, suppression d'un compte |
| `onboarding.html` | état, création du coffre |
| `import.html` | état, import de comptes |
| `options.html` | état, verrouillage, changement de phrase de passe, effacement, réglages, suppression d'un compte |

### Réponses et erreurs

- Chaque réponse est un `Result` sérialisable en JSON : `{ ok: true, value }`, avec `null` pour une opération sans
  valeur, car `undefined` disparaît en JSON ; ou `{ ok: false, error }`, avec un code opaque.
- Codes possibles :
  - refus du routeur ;
  - erreurs du coffre (ADR-0009) ;
  - `delai-invalide` pour des réglages hors limites ;
  - `erreur-interne`.
- Côté page, le client (`src/messaging/client.ts`) ajoute deux codes : `service-injoignable` quand l'envoi échoue,
  `reponse-invalide` quand la réponse est mal formée. Il est typé : chaque message donne le type de sa réponse.

### Import

La page envoie `{ issuer, account, secret, algorithm, digits, periodSeconds }`, avec le secret en base64, comme le
prévoit le plan initial. Le service worker ne fait jamais confiance à ce qu'une page a préparé :

- il décode le secret, le repasse par `createTotpParameters`, puis efface le tampon décodé ;
- un seul compte invalide fait refuser tout le message ;
- le coffre renettoie les libellés (ADR-0008).

### Verrouillage automatique

- **Actions qui repoussent l'échéance**, seulement si elles réussissent : création, déverrouillage, changement de
  phrase de passe, import, suppression, réglages, et liste des codes demandée par l'utilisateur (`trigger: 'user'`).
- **Ce qui ne la repousse pas** : l'état du coffre, le rafraîchissement automatique des codes (`trigger: 'tick'`) et
  les échecs.
- **Alarme** : une seule, `verrouillage-auto` (`chrome.alarms`, précise à 30 s près). À son déclenchement, le coffre
  se verrouille si l'échéance est passée, si aucune activité lisible n'est connue ou si l'horloge est revenue avant
  la dernière activité ; sinon l'alarme est reprogrammée.
- **Session de l'ordinateur** : `chrome.idle` verrouille à l'état `locked`, jamais sur une simple inactivité.
- Verrouiller ou effacer le coffre annule l'alarme. Changer le délai reprogramme aussitôt l'échéance en cours.

### Frontière de l'interface

Les pages de l'extension partagent l'origine du service worker : techniquement, elles pourraient lire la clé de
session. Une règle ESLint interdit donc à `src/ui` l'accès à `chrome.storage` et l'import de `core/vault` et de
`core/crypto`. Les pages ne parlent au coffre que par le client de messagerie.

### Écarts au plan initial

- **L'effacement n'exige pas la phrase de passe** : désinstaller l'extension efface déjà tout, et l'exiger piégerait
  quelqu'un qui l'a oubliée, sans aucun gain de sécurité. La phase 6 demandera une confirmation explicite.
- **Le renommage d'un compte est retiré de la v1**, car aucune interface ne l'utilise.
- **Deux messages de réglages sont ajoutés** (`settings/get`, `settings/update`) pour la page d'options.
- **Les pages d'accueil, d'import et d'options sont provisoires**, sans fonctionnalité ; elles permettent de tester
  les droits de chaque page dès maintenant.

### Fichiers livrés

Le service worker embarque désormais le coffre et hash-wasm. L'en-tête de licence de hash-wasm cite
`https://www.npmjs.com/package/hash-wasm`, sans aucune requête : le contrôle des fichiers livrés autorise cette
valeur exacte, comme l'annonçait l'ADR-0009.

### Extensions de test

- **Sonde** (`tests/e2e/fixtures/probe-extension/`) : depuis sa propre page, elle tente `chrome.runtime.sendMessage`
  puis `chrome.runtime.connect`. Une page, contrairement au service worker de la phase 0, n'est pas arrêtée après
  30 s : la sonde reste disponible quelle que soit la durée des tests.
- **Témoin** (`tests/e2e/fixtures/control-extension/`) : sans clé `externally_connectable`, il répond à tout message
  externe. Si la sonde le joint, son échec contre OTP Vault prouve un vrai blocage, pas une sonde défaillante.
- Les deux sont écrits en JavaScript brut et exclus d'ESLint ; `check:sources` et gitleaks les analysent quand même.

## Preuves

- **Bout en bout, dans Chrome et dans Brave**, avec le vrai Argon2id (huit tests par navigateur) :
  - création du coffre depuis la page d'accueil, import, puis codes affichés par la popup, identiques à ceux que
    Node calcule pour la même fenêtre, et sans aucun secret dans la réponse ;
  - la popup qui demande à créer le coffre est refusée ; un message mal formé aussi ;
  - la sonde n'atteint OTP Vault ni par `sendMessage` ni par `connect`, même avec un message d'effacement, alors
    qu'elle joint le témoin par les deux canaux ; le coffre reste intact ;
  - le service worker arrêté redémarre, et le coffre reste déverrouillé ;
  - l'alarme tombe cinq minutes après une action de l'utilisateur et après un déverrouillage ; elle disparaît au
    verrouillage, et un déverrouillage manqué n'en programme aucune ;
  - après un redémarrage du navigateur sur le même profil, l'identifiant de l'extension est inchangé et le coffre
    est verrouillé mais présent : il se rouvre et redonne les mêmes codes.
- **Le test de la sonde sait échouer** : avec un écouteur externe ajouté et `externally_connectable` retiré des
  fichiers construits, la sonde atteint le service worker et le test échoue.
- **Tests unitaires** :
  - chaque sorte de message, chaque clé en trop ou manquante, chaque borne, une clé `__proto__` ;
  - fuzzing : 2 000 valeurs quelconques ne font jamais lever d'exception, 500 messages valables sont tous acceptés,
    et 500 messages valables auxquels on ajoute une clé sont tous refusés ;
  - la table des droits est vérifiée case par case (44 cas) ;
  - le routeur est testé avec le vrai coffre et le vrai verrouillage automatique, sur des ports en mémoire et une
    horloge simulée ; chaque réponse traverse JSON sans altération.
- Couverture de 100 % des nouveaux fichiers. Essai de mutation : 43 défauts plausibles, tous détectés.

## Constats de la phase 5

- **Essai de mutation** : sans que les tests le voient, une dernière activité relue négative ou non entière pouvait
  être acceptée. À l'alarme, elle verrouille de toute façon. En revanche, un changement de délai aurait programmé une
  alarme dans le passé : ce cas est désormais testé.
- **fast-check crée parfois des objets sans prototype** : le parseur rend toujours des objets ordinaires, comme ceux
  qu'apporte le transport JSON. La propriété compare donc au message transporté.
- **Branche inatteignable** : l'extraction du chemin de la page passait par un repli qu'aucune adresse ne pouvait
  atteindre. Elle est réécrite sans ce repli.

## Conséquences

- Phase 6 : les vraies interfaces (popup, création du coffre, assistant d'import, options) s'appuient sur
  `createVaultClient(chrome.runtime.sendMessage)` ; l'installation ouvrira la page d'accueil.
- La vérification manuelle de l'événement « session verrouillée » reste dans la checklist de la phase 0 : on ne
  peut pas la simuler sans écran.
