# Modèle de menaces — OTP Vault 1.4

OTP Vault calcule sur l'ordinateur, sans connexion, les codes TOTP de comptes importés depuis Google Authenticator.
Ce document dit contre quoi la version 1.4 protège, comment, et ce qui reste à la charge de l'utilisateur. Chaque
protection renvoie à la décision (ADR) qui la fonde et aux tests qui la vérifient. Il intègre la sauvegarde
chiffrée (phase 8a), le déverrouillage par empreinte (phase 9) et le rappel de sauvegarde (phase 10) ; la refonte
visuelle (phase 11, ADR-0017) ne change aucune protection.

## Le compromis de départ

La double authentification est solide parce que le second facteur est sur un autre appareil. En copiant les secrets
sur l'ordinateur où l'on tape ses mots de passe, les deux facteurs se retrouvent sur la même machine : un logiciel
malveillant actif sur cet ordinateur peut obtenir les deux. **Aucune mesure technique ne peut l'empêcher.** D'où la
règle d'usage, rappelée par l'accueil et par l'assistant d'import : garder sur le téléphone la messagerie principale,
le compte Google, le gestionnaire de mots de passe et la banque.

## Menaces

| # | Menace | Protections de la v1.4 | Fondements | Risque restant |
| --- | --- | --- | --- | --- |
| T1 | **Logiciel voleur de données** qui copie le profil du navigateur, ou un fichier de sauvegarde | Coffre entièrement chiffré, noms des comptes compris : Argon2id (256 Mio, 3 passes) puis AES-256-GCM ; clé jamais écrite sur disque ; tentatives de déverrouillage limitées ; une sauvegarde est chiffrée de la même façon ; la copie de la DEK propre à l'empreinte est chiffrée par une clé que seule la clé d'accès, après vérification de l'utilisateur, permet de recalculer, et elle ne va jamais dans une sauvegarde | ADR-0002, ADR-0009, ADR-0014, ADR-0015 | Force brute hors ligne si la phrase de passe est faible, sur le profil comme sur une sauvegarde |
| T2 | **Logiciel malveillant actif** : frappe, mémoire, fichiers de l'extension | Verrouillage après 5 min d'inactivité, avec la session de l'ordinateur et à la fermeture du navigateur ; secrets remis à zéro autant que JavaScript le permet ; avec l'empreinte, la phrase de passe est tapée moins souvent | ADR-0001, ADR-0009, ADR-0010, ADR-0015 | **Impossible à couvrir** : la machine est compromise |
| T3 | **Page web malveillante** | Aucun script injecté dans les pages, aucun accès aux sites, aucun fichier exposé ; messagerie externe fermée ; CSP stricte avec Trusted Types | ADR-0001, ADR-0010 | Une faille du navigateur |
| T4 | **Autre extension malveillante** | Stockage isolé ; messages des autres extensions refusés (vérifié avec une sonde et un témoin) ; presse-papiers vidé 30 s après une copie | ADR-0010, ADR-0013 | Lecture du presse-papiers pendant ces 30 s ; extension ayant accès à la page où l'on colle le code |
| T5 | **QR piégé** : script, libellé trompeur, données mal formées | Lecteur protobuf écrit à la main, borné et soumis au fuzzing ; libellés nettoyés (caractères invisibles et d'inversion du sens d'écriture) ; affichage en texte seulement | ADR-0007, ADR-0008 | Très faible |
| T6 | **Chaîne d'approvisionnement** : paquet piégé, code distant | Trois dépendances d'exécution, à version exacte et publiées depuis plus de 14 jours, sans script d'installation ; aucun code distant (`connect-src 'self'`) ; fichiers livrés contrôlés (liste exacte, ni `eval` ni URL distante) ; empreinte du `.wasm` vérifiée ; paquet reproductible | ADR-0006, ADR-0012, ADR-0013 | Faible |
| T7 | **Fuite pendant l'import** : photo du QR, capture oubliée | Caméra traitée en mémoire, éteinte dès la lecture finie ; aucune image conservée ; champ de collage vidé ; avertissements sur les captures | ADR-0012 | Dépend des gestes de l'utilisateur |
| T8 | **Accès physique, regard indiscret, partage d'écran** | Verrouillage automatique ; masquage facultatif des codes ; empreinte vérifiée par le capteur de l'appareil, échecs comptés avec ceux de la phrase de passe | ADR-0010, ADR-0011, ADR-0015 | Faible ; avec l'empreinte activée, un doigt contraint, ou le mot de passe de la session que le système accepte à la place du doigt, ouvre le coffre : qui craint ce risque ne l'active pas |
| T9 | **Perte du coffre** : désinstaller l'extension efface ses données | Sauvegarde chiffrée exportée depuis les options, relue strictement avant tout déchiffrement, restaurable sur un navigateur neuf ou fusionnable dans un coffre existant ; la popup et les options rappellent d'exporter tant qu'aucune sauvegarde ne contient le coffre actuel, et la fin de l'import le propose ; le téléphone reste la référence, et l'assistant d'import rappelle de refuser la suppression des comptes que propose Google Authenticator à la fin de l'export | ADR-0014, ADR-0016, ADR-0012 | Faible, si la sauvegarde exportée est gardée hors du navigateur |
| T10 | **Hameçonnage en temps réel** : un faux site relaie le code | Aucune : un code TOTP peut être hameçonné, quel que soit l'appareil qui le génère | — | Inchangé : préférer les passkeys pour les comptes critiques |

## Hypothèses

- Le navigateur et le système sont à jour, et la session de l'ordinateur se verrouille automatiquement.
- Le disque est chiffré (FileVault, BitLocker) : il protège la mémoire d'échange et les sauvegardes locales.
- L'horloge est synchronisée automatiquement : sinon, les codes sont refusés par les sites.
- La phrase de passe est propre au coffre, longue, et n'est enregistrée nulle part.
- Si l'empreinte est activée : seules des empreintes de l'utilisateur sont enregistrées sur l'appareil, et le compte
  qui synchronise la clé d'accès (identifiant Apple, par exemple) est protégé par la double authentification.

## Hors du modèle

- Un système ou un navigateur compromis, une session laissée ouverte sans surveillance.
- La sécurité des comptes eux-mêmes : récupération par courriel, codes de secours, hameçonnage.
- La synchronisation entre appareils : chaque navigateur a son propre coffre. Une sauvegarde le recopie d'un
  navigateur à l'autre, à la main.

## Vérification

La [liste de contrôle de sécurité](liste-de-controle-securite.md) reprend chaque protection, avec le test ou la
décision qui la prouve, et les vérifications qui ne peuvent se faire qu'à la main.
