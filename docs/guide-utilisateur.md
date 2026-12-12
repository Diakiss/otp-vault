# Guide d'utilisation — OTP Vault 1.4

OTP Vault affiche sur l'ordinateur, sans connexion, les codes de double authentification de comptes importés depuis
Google Authenticator. Les comptes sont gardés dans un coffre chiffré par une phrase de passe que vous seul connaissez.

## Avant tout : ce qu'il ne faut pas importer

Avec OTP Vault, vos codes sont sur le même ordinateur que vos mots de passe : un logiciel malveillant actif sur cet
ordinateur pourrait obtenir les deux. **Gardez sur votre téléphone vos comptes les plus importants** : messagerie
principale, compte Google, gestionnaire de mots de passe, banque. Pour eux, préférez les passkeys ou une clé de
sécurité. Les raisons détaillées sont dans le [modèle de menaces](modele-de-menaces.md).

## Installer

1. Obtenir l'extension, au choix :
   - **l'archive d'une version**, pour l'usage et les essais : décompresser `release/otp-vault-1.4.0.zip` dans un
     dossier à vous, hors du dossier du code source, après avoir vérifié son empreinte (voir « Vérifier le paquet ») ;
   - **le code en cours**, pour le développement : `npm ci`, puis `npm run build` ; l'extension est dans `dist/`, qui
     change à chaque construction.
2. Ouvrir la page des extensions du navigateur (`chrome://extensions`, `brave://extensions` ou `edge://extensions`).
3. Activer le **mode développeur**, puis **Charger l'extension non empaquetée** et choisir ce dossier. Sur macOS, vous
   pouvez aussi le faire glisser depuis le Finder dans la fenêtre de choix.
4. La page d'accueil s'ouvre : elle crée le coffre. Épinglez l'icône de l'extension depuis le menu des extensions,
   pour ouvrir la popup d'un clic.

Le navigateur relit l'extension dans ce dossier à chaque démarrage : ne le déplacez pas et ne le supprimez pas.
L'identifiant de l'extension ne change pas d'une installation à l'autre. Pour une nouvelle version, remplacez le contenu
du dossier par la nouvelle archive décompressée (ou reconstruisez `dist/`), puis cliquez sur **Recharger** dans la page
des extensions : le coffre est conservé. **Supprimer l'extension efface le coffre** : exportez d'abord une sauvegarde
(voir plus bas). À défaut, vos comptes restent sur votre téléphone, d'où vous pourrez les réimporter.

## Créer le coffre

Choisissez une phrase de passe :

- d'au moins 14 caractères (une phrase de cinq mots est idéale) ;
- propre à ce coffre, jamais réutilisée ailleurs ;
- jamais enregistrée dans le navigateur : les logiciels voleurs de données savent l'en extraire.

Si vous l'oubliez, le coffre ne peut pas être rouvert : effacez-le dans les options, puis réimportez vos comptes.

Vous avez une sauvegarde ? Choisissez plutôt **Restaurer une sauvegarde** sur la page d'accueil (voir plus bas).

## Importer des comptes

1. Ouvrez l'assistant : icône **+** (**Importer**) en haut de la popup.
2. Sur le téléphone, dans Google Authenticator : menu, **Transférer des comptes**, puis **Exporter des comptes**.
   Choisissez les comptes. Faites-le seul, loin des caméras et de tout partage d'écran : ces QR codes contiennent vos
   secrets en clair.
3. Lisez les QR codes :
   - **Caméra** : présentez l'écran du téléphone à 15 à 25 cm. La caméra s'éteint dès que l'export est complet.
   - **Image** : choisissez une ou plusieurs captures d'écran (PNG) ou photos (JPEG, WebP). Chrome et Brave ne lisent
     pas le HEIC, format par défaut des photos d'iPhone : préférez une capture d'écran. Transférez les images sans
     passer par le cloud, puis supprimez-les, corbeille comprise.
   - **Lien** : collez des liens `otpauth-migration://` ou `otpauth://`, un par ligne.
   Un export en plusieurs QR codes affiche sa progression (« 2/3 »).
4. **Ne supprimez rien du téléphone.** À la fin de l'export, Google Authenticator propose de supprimer les comptes du
   téléphone : refusez toujours. Le téléphone reste ainsi votre copie de secours, surtout si l'import échoue.
5. Vérifiez l'aperçu, et décochez les comptes à ne garder que sur le téléphone. Les comptes non pris en charge (à
   compteur, ou en MD5) sont listés avec leur motif.
6. Cliquez sur **Importer**. Un compte déjà présent n'est pas importé deux fois.

Si le coffre se verrouille pendant l'export sur le téléphone, rien n'est perdu : déverrouillez-le depuis l'icône de
l'extension, puis cliquez sur **Réessayer**.

## Utiliser au quotidien

- Ouvrez la popup par l'icône de l'extension, ou par le raccourci `Alt+Shift+O` (modifiable dans la page des
  raccourcis du navigateur).
- En haut de la popup, trois icônes : **+** importe des comptes, les réglages ouvrent les options, le cadenas
  verrouille le coffre. Survolez une icône pour lire son nom.
- Tapez quelques lettres pour chercher un compte ; ↑ et ↓ choisissent, Entrée copie le code. Un clic copie aussi.
- L'anneau à droite du code indique la fin de validité du code ; il passe au rouge dans les dernières secondes : mieux
  vaut alors attendre le suivant.
- Codes masqués (voir « Options ») : l'œil d'un compte affiche son code.
- Pour retirer un compte de l'extension, survolez sa ligne, cliquez sur la corbeille, puis sur **Oui, supprimer**. Le
  compte reste sur votre téléphone.
- 30 secondes après une copie, le presse-papiers est vidé : les autres extensions n'y trouvent plus le code. Ce que
  vous copiez entre-temps est effacé aussi.
- En bas de la popup, **Aucune sauvegarde de vos comptes** ou **Comptes modifiés depuis la dernière sauvegarde** signale
  que votre dernière sauvegarde ne contient pas le coffre actuel : **Exporter** ouvre les options pour en faire une.

## Verrouillage

Le coffre se verrouille tout seul après 5 minutes sans action, quand la session de l'ordinateur se verrouille et à la
fermeture du navigateur. Le cadenas en haut de la popup (**Verrouiller**) le fait aussitôt. Après plusieurs phrases de passe fausses ou
empreintes refusées, un délai croissant est imposé avant le prochain essai.

## Options

- **Verrouillage automatique** : de 1 à 60 minutes d'inactivité.
- **Affichage** : masquer les codes dans la popup, utile en public ou en partage d'écran ; la copie fonctionne toujours.
- **Presse-papiers** : désactiver l'effacement automatique, si vous le préférez.
- **Sauvegarde chiffrée** : exporter le coffre dans un fichier, ou y importer une sauvegarde (voir ci-dessous).
- **Déverrouillage par empreinte** : ouvrir le coffre avec Touch ID ou Windows Hello (voir ci-dessous).
- **Changer la phrase de passe** : tout le coffre est rechiffré.
- **Effacer toutes les données** : tapez `EFFACER` pour confirmer. Rien ne peut être récupéré ensuite.

## Sauvegarder et restaurer

Une sauvegarde est un fichier `otp-vault-sauvegarde-AAAA-MM-JJ.json`. Il contient votre coffre tel qu'il est
enregistré, chiffré par votre phrase de passe. Elle protège contre la perte du coffre (désinstallation, nouvel
ordinateur), et permet de passer d'un navigateur à l'autre sans repasser par le téléphone.

- **Exporter** : dans les options, **Exporter une sauvegarde**. Le fichier arrive dans vos téléchargements. Rangez-le
  hors du navigateur, par exemple sur une clé USB, et ne le partagez pas : qui le détient peut essayer de deviner votre
  phrase de passe.
- **Restaurer sur un navigateur neuf** : sur la page d'accueil, **Restaurer une sauvegarde**. Choisissez le fichier,
  puis tapez la phrase de passe du coffre au moment de l'export. Le coffre est recréé, protégé par cette phrase de
  passe, et déverrouillé.
- **Importer dans un coffre existant** : dans les options, **Importer une sauvegarde**, coffre déverrouillé. Les
  comptes absents sont ajoutés, ceux déjà présents sont ignorés, et le coffre garde sa propre phrase de passe.

Une sauvegarde s'ouvre toujours avec la phrase de passe du moment de l'export : après un changement de phrase de
passe, exportez-en une nouvelle. Exportez aussi après chaque import de comptes.

Les options donnent la date de la dernière sauvegarde exportée, et disent si le coffre a changé depuis : import,
suppression d'un compte ou changement de phrase de passe. Tant qu'elle n'est pas à jour, la popup le rappelle, et la
fin d'un import propose d'en exporter une. L'extension ne voit pas ce que devient le fichier : un téléchargement
annulé ou un fichier supprimé compte quand même comme une sauvegarde.

## Déverrouiller avec l'empreinte

Sur un Mac avec Touch ID, ou un PC avec Windows Hello, le coffre peut s'ouvrir avec l'empreinte au lieu de la phrase
de passe. La phrase de passe reste la clé du coffre : gardez-la.

- **Activer** : dans les options, section **Déverrouillage par empreinte**, tapez la phrase de passe actuelle, puis
  **Activer l'empreinte**. Le navigateur propose de créer une clé d'accès « OTP Vault » : acceptez, puis posez le
  doigt. Sur Mac, la clé d'accès est rangée dans l'app Mots de passe.
- **Déverrouiller** : dans la popup, **Déverrouiller avec l'empreinte**, sous le bouton de la phrase de passe, puis
  posez le doigt.
- **Au moins tous les 14 jours**, la popup demande la phrase de passe au lieu de l'empreinte, pour que vous ne
  l'oubliiez pas. Une fois la phrase de passe tapée, l'empreinte resservira.
- **Changer la phrase de passe désactive l'empreinte** : réactivez-la ensuite dans les options. Effacer le coffre, en
  créer un autre ou en restaurer un depuis une sauvegarde la désactive aussi.
- **Désactiver** : dans les options, tapez la phrase de passe, puis **Désactiver l'empreinte**. La clé d'accès
  « OTP Vault » reste dans l'app Mots de passe (ou le gestionnaire de mots de passe de l'appareil) : supprimez-la
  depuis celle-ci si vous le souhaitez.

L'empreinte ne vaut que pour ce navigateur : une sauvegarde ne l'emporte pas, et chaque navigateur s'active à part.
Les empreintes refusées comptent dans la limite des tentatives, comme les phrases de passe fausses. N'activez pas
l'empreinte si quelqu'un pourrait vous forcer à poser le doigt, ou s'il connaît le mot de passe de votre session : le
système l'accepte à la place du doigt.

## En cas de problème

| Problème | Que faire |
| --- | --- |
| Le site refuse le code | Vérifiez que l'horloge de l'ordinateur est réglée automatiquement : un écart de 30 secondes suffit à fausser les codes. |
| La caméra est refusée | Autorisez-la quand le navigateur le demande, ou importez une image, ou collez le lien. |
| Le QR code ne se lit pas | Approchez le téléphone pour que le QR remplisse le cadre, ou importez une capture. |
| « Image illisible » pour une photo d'iPhone | Le format HEIC n'est pas lu par Chrome ni Brave : importez une capture d'écran, ou réglez l'appareil photo sur « Le plus compatible » (Réglages → Appareil photo → Formats). |
| « Ce QR code vient d'un autre export » | Importez d'abord l'export en cours, ou cliquez sur **Recommencer**. |
| « Version d'export non prise en charge » | Gardez vos comptes dans Google Authenticator, sans les supprimer. Installez la dernière version d'OTP Vault (voir « Installer ») : la 1.0.0 refuse les exports des versions récentes de Google Authenticator. Comptes déjà supprimés : voir « Comptes supprimés de Google Authenticator ». |
| Phrase de passe oubliée | Effacez le coffre dans les options, puis restaurez une sauvegarde dont vous connaissez la phrase de passe, ou réimportez vos comptes depuis le téléphone. |
| « Phrase de passe incorrecte » pour une sauvegarde | Tapez la phrase de passe du coffre au moment de l'export, pas forcément l'actuelle. |
| « Cette sauvegarde est endommagée ou a été modifiée » | Le fichier a été altéré : prenez une autre copie de la sauvegarde. |
| Le rappel de sauvegarde reste dans la popup | Exportez une sauvegarde depuis les options : le rappel disparaît dès que la dernière sauvegarde contient le coffre actuel. Il revient après un import, une suppression ou un changement de phrase de passe. |
| Pas de bouton **Déverrouiller avec l'empreinte** dans la popup | L'empreinte n'est pas activée dans ce navigateur (options), ou la phrase de passe est redemandée : la popup le dit. |
| « Lecture de l'empreinte annulée » à chaque essai | La clé d'accès a peut-être été supprimée : déverrouillez avec la phrase de passe, puis, dans les options, désactivez l'empreinte et réactivez-la. |
| « Cette empreinte n'ouvre pas le coffre » | Utilisez la phrase de passe. Si l'erreur revient, désactivez puis réactivez l'empreinte dans les options. |
| « L'empreinte n'est plus active pour ce coffre » | Le coffre a changé depuis l'activation (restauration, par exemple) : déverrouillez avec la phrase de passe, puis réactivez l'empreinte. |
| « Ce navigateur ou cet appareil ne permet pas de déverrouiller le coffre par empreinte » | Mettez le navigateur à jour ; sinon, gardez la phrase de passe. |
| L'extension ne répond pas | Rechargez-la depuis la page des extensions ; le coffre est conservé, mais verrouillé. |

## Comptes supprimés de Google Authenticator

Google Authenticator n'a pas de corbeille : des comptes supprimés à la fin d'un export ne reviennent pas dans
l'application. Si l'import dans OTP Vault n'a pas abouti, il reste des pistes.

Tout de suite, pour ne rien aggraver :

- ne vous déconnectez d'aucun site, sur aucun appareil : une session ouverte permet de reconfigurer la double
  authentification sans l'ancien code ;
- si Google Authenticator est installé sur un autre appareil, activez son mode avion avant d'ouvrir l'application,
  pour que la synchronisation n'y supprime pas aussi les comptes ;
- n'effacez pas le téléphone pour le restaurer depuis une sauvegarde : les comptes ne reviennent généralement pas
  ainsi, et vous perdriez vos données récentes.

Puis, de la piste la plus rapide à la plus longue :

1. **Une capture des QR codes de l'export** : cherchez-la dans Photos, album « Supprimés récemment » compris, puis
   dans les téléchargements et la corbeille de l'ordinateur. Affichez-la en grand sur l'ordinateur et scannez-la avec
   Google Authenticator (**Transférer des comptes**, puis **Importer des comptes**) : les comptes reviennent sur le
   téléphone. Importez-la aussi dans OTP Vault, par l'onglet **Image**, puis supprimez-la, corbeille comprise.
2. **La sauvegarde Google de l'application** : dans Google Authenticator, touchez l'icône ronde en haut à droite. Si
   l'application n'est liée à aucun compte, connectez-la à votre compte Google : si cette sauvegarde a été activée un
   jour, les comptes de sa dernière synchronisation reviennent. Si l'application est déjà liée, la suppression a très
   probablement été synchronisée elle aussi.
3. **Un autre appareil** qui a encore les comptes : en mode avion, exportez-les depuis cet appareil, puis importez-les
   dans le téléphone avec Google Authenticator. Cette fois, refusez la suppression.
4. **Compte par compte**, la piste sûre mais la plus longue. Commencez par les plus importants : compte Google,
   messagerie, gestionnaire de mots de passe. Si vous êtes encore connecté au site, reconfigurez l'application
   d'authentification dans ses réglages de sécurité, scannez le nouveau QR avec le téléphone, et gardez les nouveaux
   codes de secours hors du navigateur. Sinon, utilisez un code de secours reçu à l'activation ou, à défaut, la
   procédure de récupération du site.

## Bonnes pratiques

- Une phrase de passe propre au coffre, jamais enregistrée dans le navigateur.
- Le disque chiffré (FileVault, BitLocker), et la session de l'ordinateur qui se verrouille automatiquement.
- Peu d'extensions installées, navigateur et système à jour.
- Une sauvegarde récente, gardée hors du navigateur : exportez-la après chaque import et chaque changement de phrase de
  passe.
- Pour un nouveau compte : scannez son QR d'activation avec le téléphone, puis refaites un export.
- L'empreinte, seulement sur un ordinateur personnel où vous seul avez enregistré vos empreintes.

## Vérifier le paquet

`npm run package` construit l'extension et produit `release/otp-vault-1.4.0.zip`, avec son empreinte SHA-256 dans
`release/SHA256SUMS`. Le paquet est reproductible : la même version du code donne toujours la même empreinte, que
chacun peut recalculer (`shasum -a 256 release/otp-vault-1.4.0.zip`) et comparer à celle de la version :

| Version | Code source | Empreinte SHA-256 de l'archive |
| --- | --- | --- |
| 1.4.0 | tag `v1.4.0` | `b7c2e14173be280dae9996a85d6ce88ecadc5c5ca15910fc625cf98cdabab520` |
| 1.3.0 | sans tag ni commit propre | `5b9583983d72b2f0da34ac8c7029b8ae40f6b80f8552dcd1ddc0681fb9e689f4` |
| 1.2.0 | sans tag ni commit propre | `0735962173d9cf30e99bd843c59e9ae29e7f4c5bfd8db8bd545f7bbd697dfe5a` |
| 1.1.0 | sans tag ni commit propre | `a01ec6f342a9eb97d9634798c2109386e45dcd45c7b31eeb7654f738037d52ab` |
| 1.0.0 | commit `8be849a`, sans tag | `6930577057a0ad6bb8d23415d82f78f0ad99c325211b6dcfd4dbe9c000a0d71e` |

La 1.0.0 refuse les exports des versions récentes de Google Authenticator : utilisez la dernière version. Les
versions 1.1.0 à 1.3.0 n'ont été distribuées qu'en archive, pendant le développement : leur code n'a pas de commit
propre et se retrouve dans celui de la 1.4.0. Leur empreinte sert seulement à vérifier une archive déjà installée.

Construisez l'archive d'une version depuis une copie propre de son code source, par exemple
`git worktree add --detach ../otp-vault-1.4.0 v1.4.0`, puis `npm ci` et `npm run package` dans ce dossier ; avant la
pose du tag, qui suit la liste de contrôle, désignez la version par son commit. Dans un dossier de travail modifié,
l'archive contiendrait le code en cours, sous le même nom tant que le numéro de version ne change pas.
