# ADR-0012 — Assistant d'import et lecture des QR

- **Statut** : acceptée (plan de la phase 6 validé le 2026-11-25 ; étape 6b) ; amendée le 2026-12-03 (phase 8b) et le 2026-12-12 (zxing-wasm 3.1.8)
- **Date** : 2026-11-25
- **Complète** : ADR-0003 (zxing-wasm), ADR-0008 (analyse des imports), ADR-0011 (interfaces)

## Contexte

L'analyse des exports de Google Authenticator (phase 3) et le coffre (phases 4 et 5) étaient prêts, mais aucune page
ne permettait d'importer un compte. L'assistant d'import est la seule page qui manipule des secrets : il les lit dans
des QR ou des liens, les montre sans jamais afficher le secret, puis les confie au service worker.

## Décision

### Parcours

| Étape | Contenu |
| --- | --- |
| Consignes | Export depuis Google Authenticator, à l'abri des regards ; comptes à garder sur le téléphone |
| Lecture | Caméra, images ou liens collés ; progression d'un export en plusieurs QR (« 2/3 ») |
| Aperçu | Comptes prêts, cochés par défaut (émetteur, compte, algorithme, chiffres, période), puis comptes refusés avec leur motif ; jamais un secret |
| Envoi | `accounts/import`, puis le nombre de comptes ajoutés et de doublons ignorés ; fermer l'onglet ou importer d'autres comptes |

### Session de lecture

La logique de la lecture (`src/ui/import/import-session.ts`) est pure et testée sous Node :

- un lien `otpauth://` ajoute un compte ;
- un QR d'export commence un lot, ou le complète (ADR-0008) ;
- un texte déjà lu est ignoré, même s'il revient avec un autre encodage, car la caméra relit le même QR à chaque image ;
- un QR d'un autre export est refusé tant que l'export en cours n'est pas importé ;
- l'aperçu attend que l'export en cours soit complet.

### Lecture des QR

- **Décodeur** : zxing-wasm 3.1.6 (build `reader`), avec les réglages de l'ADR-0003. Le module se charge à la première
  lecture, et le `.wasm` est servi par l'extension (`locateFile`).
- **Contrôle de la construction** : l'empreinte du `.wasm` copié doit être celle que publie zxing-wasm
  (`ZXING_WASM_SHA256`), sinon la construction échoue.
- **Dépendances transitives** de zxing-wasm : trois paquets de types seulement, sans aucun fichier JavaScript.
- **Image** : décodée par le navigateur (`createImageBitmap`, donc tous les formats qu'il connaît), lue sur un
  `OffscreenCanvas`, puis oubliée. Le champ de fichier est vidé dès la lecture. Plusieurs images peuvent être
  choisies à la fois, pour un export en plusieurs QR.
- **Caméra** :
  - 1080p demandé, caméra arrière si l'appareil en a une ; une image analysée toutes les 120 ms ;
  - elle s'éteint quand l'export est complet ou qu'un compte `otpauth://` est lu, quand l'utilisateur l'arrête, quand
    l'onglet est masqué et quand la page change d'étape ;
  - le canevas de lecture est vidé à l'arrêt ;
  - un accès refusé, une caméra absente ou indisponible donnent chacun leur message.
- **Collage** : un ou plusieurs liens, séparés par des espaces ou des retours à la ligne. Le champ est vidé après la
  lecture, et le correcteur orthographique y est désactivé : en mode amélioré, celui de Chrome enverrait le texte à
  Google.

### Coffre verrouillé pendant l'import

L'export sur le téléphone peut prendre plus que le délai de verrouillage. La lecture reste possible coffre
verrouillé. À l'envoi, un coffre verrouillé garde les comptes lus et affiche un message : l'utilisateur déverrouille
le coffre depuis l'icône de l'extension, puis clique sur « Réessayer ». La page d'import ne reçoit donc pas le droit
de déverrouiller : la table des droits de l'ADR-0011 ne change pas.

### Mémoire

- Après un import réussi, ou si l'utilisateur recommence, les secrets lus et leurs copies validées sont remis à zéro.
- Limites connues (menace T2) : les textes lus et les secrets envoyés en base64 sont des chaînes, que JavaScript ne
  permet pas d'effacer ; les images décodées restent un temps dans la mémoire du navigateur.

### Contrôle des fichiers livrés

- Dans une URL écrite en gabarit, chaque `${…}` devient `${}` : esbuild renomme les variables d'une construction à
  l'autre. Un hôte dynamique, comme `https://${hôte}/`, reste signalé.
- Exception exacte, version comprise : `https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.6/dist/${}/${}`. C'est le
  chemin de chargement par défaut du `.wasm`, jamais utilisé, et que la CSP bloquerait. Mettre zxing-wasm à jour
  obligera à revoir l'exception.

### Images de test

- Les QR sont générés pendant les tests par le module d'écriture de zxing-wasm. Le PNG uni et la vidéo `.y4m` viennent
  de petits encodeurs de test (zlib de Node). Aucune image n'entre dans le dépôt, aucune dépendance n'est ajoutée, et
  les dossiers temporaires sont supprimés.
- **Caméra simulée** : options de Chrome `--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream` et
  `--use-file-for-fake-video-capture`, valables aussi dans Brave.

## Preuves

- **De bout en bout, dans Chrome et dans Brave**, uniquement par l'interface (8 tests par navigateur) :
  - création du coffre depuis l'accueil, puis ouverture de l'assistant ;
  - collage d'un export (un compte prêt, un HOTP, un MD5) et d'un lien `otpauth://` : champ vidé, comptes HOTP et MD5
    refusés avec leur motif, deux comptes ajoutés ;
  - texte qui n'est pas un lien d'import refusé ;
  - export en deux images, avec une image sans QR et le QR d'un autre export refusés, progression « 1/2 » puis
    « 2/2 », et un compte décoché qui n'est pas importé ;
  - export filmé par la caméra simulée, puis toutes les pistes de la caméra arrêtées ;
  - coffre verrouillé pendant l'aperçu : comptes gardés, puis import après déverrouillage par la popup ;
  - codes affichés par la popup égaux au calcul TOTP de référence, puis verrouillage ;
  - aucune requête hors de l'extension (le `.wasm` vient d'elle), aucune erreur, CSP et Trusted Types actifs.
- **Tests unitaires** :
  - session de lecture : progression, doublons, autre export, ordre des comptes quel que soit l'ordre de lecture
    (propriété), sélection, effacement ;
  - lecture d'un export dense de 10 comptes à 4 pixels par module, avec les réglages de l'ADR-0003, et du même QR
    redessiné depuis sa matrice ;
  - messages et erreurs de caméra ; normalisation des gabarits d'URL.
- Les tests de bout en bout des phases précédentes passent sans changement d'assertion. Les fonctions utilitaires des
  pages ont été déplacées dans `tests/e2e/support/ui-pages.ts`.
- Couverture de 100 % des nouveaux fichiers. Essai de mutation : 24 défauts plausibles, tous détectés. Les réglages de
  robustesse du décodeur (`tryHarder`, `tryRotate`, `tryDownscale`) ne se mesurent pas sur des images nettes : leurs
  preuves restent celles de la phase 0 (ADR-0003).

## Constats de la phase 6b

- **Onglet d'arrière-plan** : un test de bout en bout bloquait sur un clic. L'accueil, ouvert à l'installation,
  passait au premier plan ; or le navigateur suspend le rendu des onglets d'arrière-plan, et Puppeteer attend qu'un
  élément soit visible pour cliquer. Le test attend désormais l'accueil, puis ramène l'assistant au premier plan.
- **URL de zxing-wasm** : relevée sous forme de gabarit avec des noms de variables générés, d'où la normalisation des
  gabarits plutôt qu'une exception fragile.
- **Essai de mutation** : deux manques comblés. Chaque motif de refus a désormais un message distinct, et seule une
  vraie `DOMException` est interprétée par son nom.
- **Lien `otpauth://`** : le nom brut d'un compte y est l'étiquette entière (« Émetteur:compte ») ; c'est l'aperçu qui
  sépare l'émetteur du compte. Un test qui supposait le contraire a été corrigé.

## À confirmer manuellement

- Une vraie webcam face à un vrai écran de téléphone, avec l'extension elle-même (la phase 0 l'a vérifié avec son banc
  d'essai).
- L'invite d'autorisation de la caméra à la première utilisation, puis un refus.
- Une capture d'écran HEIC ou WebP prise sur un vrai téléphone, avec un export synthétique.

## Constat après la v1.0 (2026-11-26)

- **HEIC non décodé** : Chrome 158 et Brave (Chromium 157) refusent une image HEIC (`createImageBitmap` lève
  `InvalidStateError`), alors qu'ils décodent la même image en PNG. Une photo d'iPhone, en HEIC par défaut, donne donc
  « Image illisible ». Les captures d'écran (PNG) et les photos JPEG ou WebP sont lues.
- **Traitement** : la v1.0.0 garde ce comportement, désormais décrit dans le guide (onglet Image, problèmes) et attendu
  par la liste de contrôle. Un décodeur HEIC serait une lourde dépendance d'exécution de plus (ADR-0006) ; un message
  propre au HEIC, plus clair que « Image illisible », serait la piste la plus simple.

## Constat après la v1.0 (2026-11-27) : suppression des comptes du téléphone

- **Constat** : à la fin d'un export, Google Authenticator propose de supprimer du téléphone les comptes exportés.
  Après un export refusé par OTP Vault (ADR-0008), cette suppression, acceptée, a fait perdre les comptes : le
  téléphone en avait la seule copie. Les consignes demandaient de garder les comptes sur le téléphone, mais rien ne
  le rappelait au moment de cette proposition, et le message de refus n'en disait rien.
- **Décision** :
  - consignes : un encadré « Ne supprimez rien du téléphone » annonce la proposition et demande de toujours la
    refuser ;
  - lecture : le même rappel reste affiché sous les modes de lecture, car la proposition arrive pendant que
    l'assistant lit les QR. Sans rôle `status`, il n'est pas annoncé comme un message : il ne signale aucun
    événement ;
  - refus d'une version : « Version d'export non prise en charge : gardez vos comptes dans Google Authenticator,
    sans les supprimer. » Aucun code d'erreur n'est ajouté ;
  - guide : la consigne dans « Importer des comptes », et une section « Comptes supprimés de Google Authenticator »
    qui donne les pistes de récupération.
- **Preuves** : un neuvième test de bout en bout par navigateur, sur un profil neuf : encadré des consignes, rappel
  pendant la lecture, export de version inconnue refusé avec le rappel, puis export en version 2 importé ; un test
  unitaire du message de refus.

## Mise à jour de zxing-wasm en 3.1.8 (2026-12-12)

- **Pourquoi** : la 3.1.8 embarque ZXing-C++ 3.2.0, qui apporte des correctifs de sécurité. Le décodeur lit des images
  qui ne viennent pas de l'extension : photos, captures d'écran, images de la caméra. La 3.1.8 abandonne aussi la
  dépendance `type-fest`, et la 3.1.7, qu'elle inclut, rend le WebAssembly compatible avec des navigateurs plus anciens.
- **Délai de 14 jours** (ADR-0006) : la 3.1.8 a été publiée le 2026-11-24, 18 jours plus tôt. La 3.1.9, publiée le
  2026-12-11, est écartée.
- **Exception exacte** : elle devient `https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.8/dist/${}/${}`, et le test
  unitaire qui fige cette version change avec elle, sur décision de l'utilisateur. Toute autre version de l'URL reste
  refusée.
- **Intégrité** : à chaque construction, le `.wasm` copié dans l'extension est comparé à l'empreinte que publie
  zxing-wasm 3.1.8 (`ZXING_WASM_SHA256`).

## Conséquences

- zxing-wasm 3.1.6 devient la troisième et dernière dépendance d'exécution prévue par le plan initial.
- Phase 7 : durcissement (effacement du presse-papiers, revue de sécurité), guide utilisateur et icônes.
