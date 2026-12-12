# Registre des décisions d'architecture (ADR)

Chaque décision structurante est consignée dans un fichier numéroté : contexte, décision, preuves, conséquences.
Une ADR acceptée n'est pas réécrite : un constat ultérieur s'ajoute à sa fin et, s'il change une règle, l'ADR est
marquée « amendée », avec la date. Une décision abandonnée est remplacée par une nouvelle ADR, qui le signale.

| N° | Décision | Statut |
| --- | --- | --- |
| [0001](0001-architecture-coffre-service-worker.md) | Le service worker est le seul détenteur de la clé du coffre | Acceptée |
| [0002](0002-derivation-de-cle-argon2id.md) | Argon2id (hash-wasm) : m = 256 Mio, t = 3, p = 4 | Acceptée |
| [0003](0003-decodage-qr-zxing-wasm.md) | zxing-wasm comme décodeur QR unique | Acceptée |
| [0004](0004-distribution-non-empaquetee.md) | Distribution non empaquetée avec une `key` fixe | Acceptée |
| [0005](0005-outil-e2e-puppeteer.md) | Puppeteer à la place de Playwright pour les tests de bout en bout | Acceptée |
| [0006](0006-chaine-d-outils.md) | Chaîne d'outils minimale (esbuild, `node:test`, TypeScript 6) et règles d'approvisionnement | Acceptée |
| [0007](0007-conventions-du-domaine.md) | Conventions du domaine (`Result`, types nominaux, horloge en paramètre) et moteur OTP | Acceptée |
| [0008](0008-import-google-authenticator.md) | Analyse des imports Google Authenticator : formats, limites, libellés, lots | Acceptée, amendée (phase 8b) |
| [0009](0009-coffre-chiffre.md) | Coffre chiffré : chaîne de clés, enveloppe, opérations, limitation des tentatives | Acceptée |
| [0010](0010-service-worker-et-messagerie.md) | Service worker et messagerie : contrôles du routeur, droits des pages, verrouillage automatique | Acceptée |
| [0011](0011-interfaces.md) | Interfaces : accueil, popup et options ; textes, masquage des codes, droits des pages revus | Acceptée |
| [0012](0012-assistant-d-import.md) | Assistant d'import : lecture des QR par caméra, image ou lien, aperçu, effacement des secrets | Acceptée, amendée (phase 8b, zxing-wasm 3.1.8) |
| [0013](0013-durcissement-v1.md) | Durcissement de la v1.0 : presse-papiers, icônes, paquet reproductible, revue de sécurité | Acceptée |
| [0014](0014-sauvegarde-chiffree.md) | Sauvegarde chiffrée : export, restauration et fusion, sans nouvelle permission ni nouveau code d'erreur | Acceptée |
| [0015](0015-deverrouillage-par-empreinte.md) | Déverrouillage par empreinte : WebAuthn et PRF, seconde copie de la DEK, phrase de passe redemandée tous les 14 jours | Acceptée |
| [0016](0016-rappel-de-sauvegarde.md) | Rappel de sauvegarde : empreinte du coffre au dernier export, rappel dans la popup et les options, sans nouvelle permission | Acceptée |
| [0017](0017-refonte-visuelle.md) | Refonte visuelle : style plat et compact, actions récurrentes en icônes dessinées pour le projet, sans dépendance ni changement de la politique de sécurité | Acceptée |

Les preuves chiffrées viennent de la phase 0 ([rapport](../phase-0/rapport.md) et [résultats automatisés](../phase-0/resultats-automatises.md))
et des tests automatisés des phases suivantes, décrits dans chaque ADR.
