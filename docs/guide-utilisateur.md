# Guide d'utilisation — OTP Vault 1.0

OTP Vault affiche sur l'ordinateur, sans connexion, les codes de double authentification de comptes importés depuis
Google Authenticator. Les comptes sont gardés dans un coffre chiffré par une phrase de passe que vous seul connaissez.

## Avant tout : ce qu'il ne faut pas importer

Avec OTP Vault, vos codes sont sur le même ordinateur que vos mots de passe : un logiciel malveillant actif sur cet
ordinateur pourrait obtenir les deux. **Gardez sur votre téléphone vos comptes les plus importants** : messagerie
principale, compte Google, gestionnaire de mots de passe, banque. Pour eux, préférez les passkeys ou une clé de
sécurité. Les raisons détaillées sont dans le [modèle de menaces](modele-de-menaces.md).

## Installer

1. Construire l'extension : `npm ci`, puis `npm run build` (ou `npm run package`, voir plus bas).
2. Ouvrir la page des extensions du navigateur (`chrome://extensions`, `brave://extensions` ou `edge://extensions`).
3. Activer le **mode développeur**, puis **Charger l'extension non empaquetée** et choisir le dossier `dist/`.
4. La page d'accueil s'ouvre : elle crée le coffre.

L'identifiant de l'extension ne change pas d'une installation à l'autre. Pour une nouvelle version, reconstruisez puis
cliquez sur **Recharger** dans la page des extensions : le coffre est conservé. **Supprimer l'extension efface le
coffre** : vos comptes restent sur votre téléphone, d'où vous pourrez les réimporter.

## Créer le coffre

Choisissez une phrase de passe :

- d'au moins 14 caractères (une phrase de cinq mots est idéale) ;
- propre à ce coffre, jamais réutilisée ailleurs ;
- jamais enregistrée dans le navigateur : les logiciels voleurs de données savent l'en extraire.

Si vous l'oubliez, le coffre ne peut pas être rouvert : effacez-le dans les options, puis réimportez vos comptes.

## Importer des comptes

1. Ouvrez l'assistant : bouton **Importer** de la popup.
2. Sur le téléphone, dans Google Authenticator : menu, **Transférer des comptes**, puis **Exporter des comptes**.
   Choisissez les comptes. Faites-le seul, loin des caméras et de tout partage d'écran : ces QR codes contiennent vos
   secrets en clair.
3. Lisez les QR codes :
   - **Caméra** : présentez l'écran du téléphone à 15 à 25 cm. La caméra s'éteint dès que l'export est complet.
   - **Image** : choisissez une ou plusieurs captures. Transférez-les sans passer par le cloud, puis supprimez-les,
     corbeille comprise.
   - **Lien** : collez des liens `otpauth-migration://` ou `otpauth://`, un par ligne.
   Un export en plusieurs QR codes affiche sa progression (« 2/3 »).
4. Vérifiez l'aperçu, et décochez les comptes à garder sur le téléphone. Les comptes non pris en charge (à compteur,
   ou en MD5) sont listés avec leur motif.
5. Cliquez sur **Importer**. Un compte déjà présent n'est pas importé deux fois.

Si le coffre se verrouille pendant l'export sur le téléphone, rien n'est perdu : déverrouillez-le depuis l'icône de
l'extension, puis cliquez sur **Réessayer**.

## Utiliser au quotidien

- Ouvrez la popup par l'icône de l'extension, ou par le raccourci `Alt+Shift+O` (modifiable dans la page des
  raccourcis du navigateur).
- Tapez quelques lettres pour chercher un compte ; ↑ et ↓ choisissent, Entrée copie le code. Un clic copie aussi.
- Le compte à rebours indique la fin de validité du code ; dans les dernières secondes, mieux vaut attendre le suivant.
- 30 secondes après une copie, le presse-papiers est vidé : les autres extensions n'y trouvent plus le code. Ce que
  vous copiez entre-temps est effacé aussi.

## Verrouillage

Le coffre se verrouille tout seul après 5 minutes sans action, quand la session de l'ordinateur se verrouille et à la
fermeture du navigateur. Le bouton **Verrouiller** le fait aussitôt. Après plusieurs phrases de passe fausses, un délai
croissant est imposé avant le prochain essai.

## Options

- **Verrouillage automatique** : de 1 à 60 minutes d'inactivité.
- **Affichage** : masquer les codes dans la popup, utile en public ou en partage d'écran ; la copie fonctionne toujours.
- **Presse-papiers** : désactiver l'effacement automatique, si vous le préférez.
- **Changer la phrase de passe** : tout le coffre est rechiffré.
- **Effacer toutes les données** : tapez `EFFACER` pour confirmer. Rien ne peut être récupéré ensuite.

## En cas de problème

| Problème | Que faire |
| --- | --- |
| Le site refuse le code | Vérifiez que l'horloge de l'ordinateur est réglée automatiquement : un écart de 30 secondes suffit à fausser les codes. |
| La caméra est refusée | Autorisez-la quand le navigateur le demande, ou importez une image, ou collez le lien. |
| Le QR code ne se lit pas | Approchez le téléphone pour que le QR remplisse le cadre, ou importez une capture. |
| « Ce QR code vient d'un autre export » | Importez d'abord l'export en cours, ou cliquez sur **Recommencer**. |
| Phrase de passe oubliée | Effacez le coffre dans les options, puis réimportez vos comptes depuis le téléphone. |
| L'extension ne répond pas | Rechargez-la depuis la page des extensions ; le coffre est conservé, mais verrouillé. |

## Bonnes pratiques

- Une phrase de passe propre au coffre, jamais enregistrée dans le navigateur.
- Le disque chiffré (FileVault, BitLocker), et la session de l'ordinateur qui se verrouille automatiquement.
- Peu d'extensions installées, navigateur et système à jour.
- Pour un nouveau compte : scannez son QR d'activation avec le téléphone, puis refaites un export.

## Vérifier le paquet

`npm run package` construit l'extension et produit `release/otp-vault-1.0.0.zip`, avec son empreinte SHA-256 dans
`release/SHA256SUMS`. Le paquet est reproductible : la même version du code donne toujours la même empreinte, que
chacun peut recalculer (`shasum -a 256 release/otp-vault-1.0.0.zip`) et comparer à celle du tag `v1.0.0`.
