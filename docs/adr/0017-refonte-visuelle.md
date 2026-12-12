# ADR-0017 — Refonte visuelle : style plat, compact, actions en icônes

- **Statut** : acceptée (maquette et plan de la phase 11 validés le 2026-12-12)
- **Date** : 2026-12-12
- **Complète** : ADR-0011 (interfaces), ADR-0012 (assistant d'import), ADR-0016 (rappel de sauvegarde)

## Contexte

Les pages de la 1.3 encadraient chaque section, chaque compte, chaque champ et chaque bouton d'une bordure. La popup
plaçait trois boutons à texte en en-tête et en pied, une barre de progression et un bouton « Supprimer » sous chaque
compte : peu de comptes tenaient à l'écran. L'utilisateur a demandé une interface plus jolie et plus compacte, avec moins
de bordures et plus d'aplats, où les boutons qui peuvent devenir des icônes le deviennent.

Trois contraintes encadrent la refonte :

- **La politique de sécurité des pages** (manifest) : `default-src 'self'` interdit les styles en ligne, les polices et
  les images venues d'ailleurs, et les images `data:` ; `require-trusted-types-for 'script'` interdit l'écriture HTML
  par chaîne.
- **Les tests existants**, qui ne changent pas : ils trouvent les boutons par leur texte (`::-p-text(…)`), par leurs
  classes (`.account__footer .button--danger`) ou par leur nom (`aria-label^="Afficher"`).
- **L'accessibilité** déjà acquise (ADR-0011) : noms des commandes, focus visible, contrastes.

## Décision

### Style

- **Aucune bordure** : les zones se distinguent par leur fond (page, carte, champ) et par l'espace. Les sections des
  pages deviennent des cartes plates ; les champs, des aplats ; les messages, des fonds teintés avec l'icône du ton.
- **Couleurs** : nouvelle palette claire et sombre, accent indigo (`#4f46e5`, `#8b93ff` en sombre). Texte à 4,5:1 au
  moins sur chaque fond où il paraît ; commandes (interrupteurs) à 3:1 au moins.
- **L'icône de la barre d'outils garde son bleu** (`#2f5d8a`) : sa couleur est fixée par un test existant
  (`tests/unit/icon.test.ts`), qui ne change pas. Dans les pages, la marque est redessinée en indigo.
- **Popup compacte** (360 px) : une ligne par compte, avec une pastille à l'initiale du service, ses libellés coupés
  par des points de suspension, le code, puis un anneau pour le temps qui reste. La pastille prend l'une de huit
  teintes, déduite du libellé par un hachage (FNV-1a, suivi du finaliseur de MurmurHash3) : un service garde sa
  couleur, sans rien stocker.
- **Réglages tout ou rien** : la case à cocher prend l'aspect d'un interrupteur, sans changer de nature
  (`<input type="checkbox">`).
- **Messages passagers de la popup** (« Code copié ») : en bas, par-dessus la liste, sans la décaler ni capter les
  clics (`pointer-events: none`) ; le constat de la phase 10 (un affichage tardif qui fait rater un clic) ne peut pas
  se reproduire avec eux.
- **Mouvements** : transitions de 120 à 150 ms, coupées quand le système demande moins d'animations.

### Icônes

- **Dessinées pour le projet**, au trait, sur une grille de 24 unités (`src/ui/components/icon-paths.ts`), insérées
  dans le DOM comme SVG et colorées par la feuille de style. Ni police, ni bibliothèque, ni image : aucune dépendance,
  rien qui heurte la politique de sécurité.
- **Règle de la refonte** :
  - **Icône seule** pour les actions récurrentes et universelles : importer (+), options, verrouiller (en-tête de la
    popup), afficher un code masqué (œil), supprimer un compte (corbeille), afficher la phrase de passe (œil).
  - **Icône et texte** quand le texte précise l'action : déverrouiller avec l'empreinte, exporter, importer une
    sauvegarde, choix de la méthode d'import (caméra, image, lien).
  - **Texte seul** pour l'action principale d'un formulaire et pour les confirmations (« Déverrouiller »,
    « Oui, supprimer », « Annuler », « Enregistrer »…).
- **Un bouton-icône garde son libellé dans le DOM**, en texte réservé aux lecteurs d'écran, centré dans le bouton : c'est
  son nom accessible, son infobulle le répète pour la souris, et les tests qui cherchent le bouton par son texte le
  trouvent toujours. Un clic qui vise ce libellé atteint le bouton.
- **La corbeille** n'apparaît qu'au survol, au focus ou sur la ligne choisie ; elle reste dans la page (opacité nulle)
  et garde sa place, pour qu'aucune ligne ne bouge.

### Interfaces

- `Icon`, `IconButton`, `Brand`, `PageHeader` (`src/ui/components/`), `CountdownRing` (`src/ui/popup/`).
- Logique testée à part, dans des fichiers `.ts` : `icon-paths.ts` (tracés), `avatar.ts` (initiale et teinte),
  `countdown-ring.ts` (longueur du trait de l'anneau).
- Composants partagés modifiés sans changer leurs propriétés : `Notice` (icône du ton devant le texte),
  `PassphraseField` (l'œil dans le champ, mêmes `aria-pressed` et `aria-controls`), `ConfirmAction` (premier temps en
  icône, à la demande).
- Popup : l'import passe du pied à l'en-tête ; le pied disparaît. Le déverrouillage par empreinte passe sous le bouton
  de la phrase de passe.
- Textes ajoutés : les touches de la recherche (`↑↓`, `⏎`) et le nom du bouton de suppression d'un compte
  (« Supprimer … »).

## Limites acceptées

- **Le bleu de l'icône de la barre d'outils diffère de l'indigo des pages**, tant que le test qui le fixe n'est pas
  modifié avec l'accord de l'utilisateur.
- **La corbeille cachée** se découvre au survol : sur un écran tactile sans survol, elle apparaît sur la ligne choisie
  ou au focus.
- **Un message passager couvre le bas de la popup** trois secondes ; il ne capte aucun clic.

## Preuves

- **De bout en bout, dans Chrome et dans Brave** (`tests/e2e/design.e2e.ts`, 9 tests par navigateur) : chaque bouton
  de la popup et des options a un nom, chaque icône son infobulle ; les actions de l'en-tête sont des icônes ; la popup
  tient dans ses 360 px avec des libellés très longs, coupés ; la corbeille n'apparaît qu'au survol ou sur la ligne
  choisie ; le message de copie flotte sans décaler la liste ni capter les clics ; le thème suit le réglage clair ou
  sombre du système ; un bouton-icône s'actionne quand on vise son nom ; aucun décalage de la mise en page après le
  premier affichage, dans la popup et dans les options (API Layout Instability du navigateur) ; les interrupteurs
  restent des cases à cocher ; aucune erreur dans les pages, violations de la politique de sécurité comprises.
- **Tous les tests de bout en bout existants passent sans modification** : ils trouvent les boutons devenus icônes
  par leur texte, leurs classes ou leur nom.
- **Tests unitaires** (13) : tracés des icônes (jeu prévu, syntaxe, unicité, départ dans la grille, géométrie des
  cercles et rectangles), pastilles (initiale, accents, libellé sans lettre, teinte stable, répartie sur les huit,
  dépendant de chaque caractère en entier), anneau (bornes, milieu, part illisible).
- **Mutation** : 28 défauts injectés dans une copie du code, tous détectés. 23 l'ont été par les tests unitaires
  (10 sur les pastilles, 6 sur l'anneau, 7 sur les icônes). Les 5 autres l'ont été par le test de la refonte : libellé
  des boutons-icônes rogné, message de copie qui capte les clics, infobulles absentes, bouton sans nom, empreinte lue
  après le premier affichage. Un premier essai avait laissé survivre un défaut, la casse comptée dans la teinte : voir
  les constats.
- **Couverture** : 100 % des nouveaux fichiers `.ts`.
- **Paquet 1.4.0** : construit deux fois, même empreinte SHA-256
  `b7c2e14173be280dae9996a85d6ce88ecadc5c5ca15910fc625cf98cdabab520` ; mêmes permissions qu'en 1.3.0 (`storage`,
  `alarms`, `idle`, `offscreen`, `clipboardWrite`).
- **Ensemble** : `npm run verify` passe, avec 567 tests unitaires et 99,96 % des lignes couvertes. De bout en bout,
  125 tests sur 126 ont passé au dernier passage complet. L'échec venait du lancement de Brave, qui n'a pas répondu à
  Puppeteer pendant 180 s, avant toute page de l'extension. Rejouée trois fois dans les deux navigateurs, la suite de la
  sauvegarde passe (30 sur 30), et le passage complet précédent, sur le même code d'interface, avait passé 122 sur 122.
- **Captures** dans Chrome, en clair et en sombre : popup (liste, codes masqués, suppression demandée, verrouillée),
  options, accueil, assistant d'import.

## Constats de la phase 11

- **Libellé des boutons-icônes rogné** : la première version cachait le libellé à la manière habituelle,
  `clip-path: inset(50%)`. Il n'avait alors aucune surface visible : un clic qui vise ce texte le jugeait hors de
  l'écran. C'est ainsi que les tests existants actionnent « Verrouiller » et « Importer » : 7 tests de bout en bout
  échouaient, dans Chrome et dans Brave. Mesure de la surface visible du libellé : 0, puis 1 une fois le rognage
  remplacé par une opacité nulle. La feuille de style a été corrigée, sans toucher aux tests.
- **Section de l'empreinte qui grandissait après le premier affichage**, depuis la phase 9 : elle lisait son état
  après l'affichage de la page des options et passait de 139 à 244 px, ce qui décalait les sections suivantes. Un clic
  sur « Effacer définitivement » tombait alors une fois sur trois sur le paragraphe au-dessus : clic à 61 ms,
  agrandissement à 68 ms. C'est la cause du constat de la phase 10 (ADR-0016). Désormais, la page des options lit
  l'état de l'empreinte avec les autres, avant le premier affichage, et le scénario réussit 5 fois sur 5. Le test de
  la refonte vérifie qu'aucun décalage n'a lieu après le premier affichage, dans la popup et dans les options.
- **Teinte des pastilles mal répartie** : l'essai de mutation a montré qu'un défaut survivait, la casse comptée dans la
  teinte, et la cause n'était pas le test. Le reste de la division par 8 d'un hachage FNV-1a ne dépend que des 3 bits
  de poids faible de chaque caractère. La casse ne pouvait donc rien changer, et « a », « i », « q » et « y »
  avaient toujours la même teinte. Prendre les bits de poids fort ne suffit pas, car la dernière multiplication de
  FNV-1a les mélange peu : 64 libellés ne couvraient alors que 4 teintes. Le finaliseur de MurmurHash3, ajouté après
  FNV-1a, répartit chaque bit de l'entrée sur tout le résultat : 64 libellés couvrent les 8 teintes, de 5 à 10 chacune.
  Un test unitaire le vérifie désormais.

## Conséquences

- L'interface n'ajoute ni permission, ni dépendance, ni requête : la surface d'attaque ne change pas.
- Une nouvelle icône s'ajoute dans `icon-paths.ts`, dont le test liste le jeu attendu.
- Les noms des boutons changent pour l'œil : le guide d'utilisation désigne désormais les icônes (+, réglages,
  cadenas, œil, corbeille).
