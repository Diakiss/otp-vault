# ADR-0011 — Interfaces : accueil, popup et options

- **Statut** : acceptée (plan de la phase 6 validé le 2026-11-25 ; étape 6a)
- **Date** : 2026-11-25
- **Complète** : ADR-0001 (frontière de l'interface), ADR-0010 (messagerie et droits des pages)

## Contexte

Le coffre fonctionnait dans le service worker, mais sans aucune interface. La phase 6 donne à l'extension ses
vraies pages, en deux étapes : 6a pour l'accueil, la popup et les options, puis 6b pour l'assistant d'import et la
lecture des QR. Cette ADR couvre l'étape 6a.

## Décision

### Pages

| Page | Ouverture | Rôle |
| --- | --- | --- |
| `onboarding.html` | Onglet, ouvert à l'installation | Compromis expliqué, comptes à garder sur le téléphone, conseils, création du coffre |
| `popup.html` | Icône de l'extension, ou raccourci `Alt+Shift+O` | Déverrouillage, liste des codes, recherche, copie, suppression d'un compte, verrouillage |
| `options.html` | Onglet (`options_ui`) | Délai de verrouillage, masquage des codes, verrouillage, changement de phrase de passe, effacement |

- **Ouverture à l'installation** : `chrome.runtime.onInstalled` ouvre l'accueil dans un onglet, par
  `chrome.tabs.create`, qui ne demande aucune permission.
- **Raccourci** : `commands._execute_action` propose `Alt+Shift+O`, modifiable dans la page des raccourcis du
  navigateur. Aucune permission n'est nécessaire.

### Organisation du code

- **Logique dans des modules `.ts` purs**, testés sous Node et par mutation :
  - retour sur la phrase de passe ;
  - recherche, présentation et masquage des codes ;
  - échéances et actualisation de la liste ;
  - sélection au clavier ;
  - écran selon l'état du coffre.
- **Composants Preact minces**, couverts par les tests de bout en bout.
- **Textes : un catalogue TypeScript** (`src/ui/text/fr.ts`) au lieu des fichiers `_locales/fr` du plan initial.
  - Chaque texte est vérifié à la compilation.
  - La table des messages d'erreur couvre tous les codes du protocole (`Record<ResponseError, string>`).
  - Un code inconnu donne un message générique. Il est cherché dans une `Map`, jamais comme propriété d'objet :
    `toString` ou `__proto__` ne peuvent rien renvoyer d'inattendu.
  - `_locales` n'apporterait rien tant qu'il n'y a qu'une langue.
- **Frontière de l'interface, sans exception** : les pages n'importent du domaine que `messaging/page-rules.ts`,
  c'est-à-dire les bornes du délai et le nombre maximal de comptes, et `checkPassphrase` pour la phrase de passe,
  ainsi que les types du protocole. Le plan prévoyait une exception ESLint pour `core/vault/passphrase.ts` :
  exposer ces seules règles depuis `messaging` garde la frontière absolue.
- **Thème commun** (`theme.css`, clair et sombre), puis un style propre à la popup et aux pages en onglet.

### Popup

- **États** : chargement, coffre absent, verrouillé, déverrouillé, erreur. Une liste refusée parce que le coffre
  s'est verrouillé ou a été effacé fait relire l'état.
- **Codes** : demandés à l'ouverture, ce qui compte comme une action de l'utilisateur (`trigger: 'user'`). Ensuite,
  ils sont actualisés juste après la première échéance (`trigger: 'tick'`, marge de 100 ms, au moins 250 ms entre
  deux actualisations), ce qui ne repousse pas le verrouillage.
- **Activité** : copier un code ou chercher reste dans la page et ne repousse pas le verrouillage. Seules les
  actions envoyées au coffre comptent.
- **Recherche** : sans tenir compte de la casse ni des accents ; chaque mot doit apparaître dans l'émetteur ou le
  nom.
- **Clavier** : la recherche a le focus à l'ouverture. ↑ et ↓ déplacent la sélection, Entrée copie le code choisi,
  Échap vide la recherche.
- **Copie** : un clic ou Entrée copie le code brut (`navigator.clipboard.writeText`). Un message le confirme ;
  l'effacement automatique du presse-papiers reste prévu en phase 7.
- **Masquage** :
  - les chiffres sont remplacés par des points, avec la même longueur et le même groupement ;
  - la copie fonctionne toujours, et « Afficher » montre un code jusqu'à l'actualisation suivante ;
  - tant que le réglage n'est pas connu, aucun code n'est affiché, même un instant ; faute de pouvoir le lire, les
    codes sont masqués.
- **Suppression d'un compte** : en deux temps. La question donne le focus à « Annuler » : une touche Entrée de trop
  ne supprime rien.
- **Déverrouillage** : le champ est vidé après chaque essai. Après trop d'échecs, l'attente imposée s'affiche
  seconde par seconde, calculée sur l'heure exacte.

### Phrase de passe

- Champ masqué par défaut et affichable à la demande, sans saisie automatique, majuscule automatique ni correcteur
  orthographique.
- Retour immédiat sur la nouvelle phrase, avec les règles mêmes du coffre : caractères manquants comptés en forme
  NFC, confirmation comparée en forme NFC. Ce retour est lié aux champs par `aria-describedby` ; il n'est pas annoncé
  à chaque touche.

### Options

- **Réglages** : le délai, de 1 à 60 minutes, et le masquage sont enregistrés ensemble par `settings/update`.
- **Changement de phrase de passe** : la phrase actuelle, puis la nouvelle saisie deux fois.
- **Effacement** : il faut taper « EFFACER » (pas de phrase de passe, ADR-0010).

### Réglage de masquage

Le plan prévoyait des réglages d'affichage séparés, avec deux messages `display/*`. Mais ils auraient ajouté une
dépendance au routeur, et la compilation du test existant du routeur aurait échoué. `hideCodes` est donc un champ
facultatif des réglages existants : absent, les codes s'affichent. Les réglages enregistrés en phase 5 restent
lisibles tels quels, sans conversion.

### Droits des pages

| Page | Changement par rapport à l'ADR-0010 | Raison |
| --- | --- | --- |
| `popup.html` | + `settings/get` | Masquer les codes si l'option est active |
| `options.html` | − `accounts/delete` | Un compte se supprime depuis la popup, seule page qui a la liste |

Le test qui fige la table des droits (`sender-policy.test.ts`) a été mis à jour avec l'accord explicite du
responsable du projet : c'est un changement de spécification, pas un défaut à masquer.

## Preuves

- **De bout en bout, dans Chrome et dans Brave**, par les vraies pages (13 tests par navigateur) :
  - l'installation ouvre l'accueil ;
  - l'accueil guide la saisie (caractères manquants, confirmation différente), puis crée le coffre ;
  - la popup affiche pour chaque compte le code donné par un calcul TOTP indépendant, avec le HMAC de Node (le calcul
    de référence redonne lui-même les vecteurs de la RFC 6238) ;
  - recherche, déplacement au clavier, copie vérifiée dans le presse-papiers ;
  - le délai choisi dans les options reprogramme l'alarme (10 minutes) ;
  - masquage des codes avec copie intacte et affichage à la demande ;
  - suppression confirmée d'un compte ;
  - verrouillage, phrase de passe refusée, puis déverrouillage ;
  - changement de phrase de passe : l'ancienne est refusée, la nouvelle ouvre le coffre ;
  - la popup ouverte revient au déverrouillage quand le coffre se verrouille ;
  - « Importer » ouvre l'assistant et ferme la popup ;
  - effacement seulement après confirmation ;
  - aucune erreur dans les pages, CSP et Trusted Types actifs sur l'accueil, la popup et les options.
- Les tests de bout en bout des phases 1 et 5 passent sans changement d'assertion. Leurs fonctions utilitaires ont
  seulement été déplacées dans `tests/e2e/support/`.
- **Tests unitaires** :
  - chaque module de logique de l'interface, avec des propriétés (sous-liste filtrée stable, code masqué sans aucun
    chiffre, sélection toujours valable, barre de progression bornée) ;
  - le masquage dans les réglages, les gardes et les droits ;
  - le contrôle de la phrase de passe, qui donne toujours le verdict de son encodage.
- Couverture de 100 % des nouveaux fichiers. Essai de mutation : 35 défauts plausibles, tous détectés.

## Constats de la phase 6a

- **Défaut trouvé par les tests de bout en bout** : après une phrase de passe incorrecte, la popup calculait
  l'attente imposée sur l'heure de la dernière seconde affichée. Un nouvel essai immédiat était bloqué jusqu'à une
  seconde, avec un faux message « Trop de tentatives ». L'attente se calcule désormais sur l'heure exacte.
- **Essai de mutation** : la garde « liste vide » de la sélection était redondante, puisque `count - 1` vaut déjà
  -1. Elle est retirée.
- **Test de fumée** : il cherche le titre dès l'ouverture de la popup. L'écran de chargement affiche donc l'en-tête.
- **La sonde CSP** inscrit volontairement des erreurs dans la console : le test relève les erreurs des pages avant
  de la lancer, dans des pages non surveillées.

## À confirmer manuellement

- Le raccourci `Alt+Shift+O` dans Chrome et Brave, et ses conflits éventuels.
- Le rendu de la vraie popup (340 px de large), en thème clair et sombre.
- La navigation au clavier avec un lecteur d'écran (VoiceOver).

## Conséquences

- Phase 6b : assistant d'import (collage, image, caméra) et décodage des QR par zxing-wasm.
- Phase 7 : effacement automatique du presse-papiers et icônes de l'extension.
