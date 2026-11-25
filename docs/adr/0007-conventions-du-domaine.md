# ADR-0007 — Conventions du domaine et moteur OTP

- **Statut** : acceptée (plan de la phase 2 validé le 2026-11-24)
- **Date** : 2026-11-24
- **Complète** : ADR-0001 (domaine pur, service worker sans état)

## Contexte

La phase 2 écrit le premier code du domaine (`src/core`) : le calcul des codes TOTP. Les phases 3 à 7 y
ajouteront l'analyse des imports, le chiffrement et les règles du coffre. Sans conventions communes, chaque module
inventerait sa propre gestion des erreurs et ses propres validations.

## Décision

### Conventions de `src/core` et `src/shared`

1. **Une erreur attendue est une valeur.** Une fonction qui reçoit une entrée non fiable (import, coffre relu)
   renvoie un `Result<T, E>` (`src/shared/result.ts`). `E` est une union de codes en français, comme
   `secret-trop-long`, que l'interface traduit en messages. Elle ne lève jamais d'exception, ce que vérifient
   des tests de propriétés.
2. **Une erreur de programmation est une exception.** Un appel qui viole un contrat (instant négatif, compteur
   hors limites) lève une `RangeError` : c'est un défaut du code appelant, pas une donnée à afficher.
3. **On valide une seule fois, à la frontière.** Une valeur validée porte un type nominal (`src/shared/brand.ts`) :
   seule sa fonction de validation peut la produire, et un objet construit à la main ne compile pas.
4. **Le domaine ne lit pas l'horloge.** L'instant est un paramètre. ESLint interdit `Date.now()`, `new Date()`
   sans argument, `Date()` et `performance.now()` dans `src/core` et `src/shared`, en plus de `chrome`, `window`
   et `document`.

### Moteur OTP (`src/core/otp`)

| Règle | Valeur | Raison |
| --- | --- | --- |
| Algorithmes | SHA-1, SHA-256, SHA-512 | Ceux de HMAC dans WebCrypto ; MD5, prévu par le format de Google, est refusé |
| Chiffres | 6 ou 8 | Les seules longueurs de Google Authenticator |
| Secret | 1 à 128 octets, copié | Moins de 128 bits reste accepté : la RFC 4226 le déconseille, mais de nombreux services utilisent 80 bits |
| Période | Entier de 1 à 300 s | Toujours 30 s pour Google Authenticator, dont l'export ne contient pas la période ; un lien `otpauth://` (phase 3) peut en préciser une autre |
| Instant | Entier de 0 à 8,64 × 10¹⁵ ms | Plage d'un objet `Date` ; fenêtre calculée en `BigInt`, sans arrondi |

- HMAC par WebCrypto, avec une clé importée non extractible à chaque calcul, puis oubliée : le service worker
  ne garde aucun état (ADR-0001).
- HOTP n'est qu'une brique de TOTP : pas de compte HOTP en v1.
- Base32 écrit à la main (RFC 4648) : décodage insensible à la casse, `=` final facultatif mais complet s'il est
  présent, bits de remplissage du dernier caractère ignorés (§ 3.5).
- Aucune dépendance : l'implémentation de référence des tests utilise `node:crypto`.

## Preuves

- Vecteurs officiels, recopiés du texte des RFC :
  - RFC 4226 : exemple du § 5.4, et annexe D (10 valeurs tronquées, 10 codes) ;
  - RFC 6238, annexe B : 6 valeurs du compteur T et 18 codes, avec une clé de 20, 32 ou 64 octets selon l'algorithme ;
  - RFC 4648, § 10 : 7 vecteurs base32.
- Tests de propriétés (fast-check) : aller-retour base32, aucune exception sur une entrée quelconque, égalité avec
  l'implémentation de référence sur des paramètres aléatoires, fenêtres alignées et stables.
- Couverture de 100 % (lignes, branches et fonctions) sur `src/core` et `src/shared`.
- Essai de mutation : sept défauts plausibles, introduits un à un dans le code, font chacun échouer de 1 à 7 tests :
  bit de signe conservé, compteur écrit à l'envers, fenêtre arrondie, minuscules refusées, remplissage non vérifié,
  secret copié par `slice()`, période nulle acceptée.

## Constats de la phase 2

- **Casse Unicode** : `'ı'.toUpperCase()` donne `I`, `'ſ'.toUpperCase()` donne `S`, et le signe kelvin
  (`'\u212A'.toLowerCase()`) donne `k`. Un décodeur qui normaliserait la casse avec ces fonctions accepterait
  des caractères hors alphabet. Le décodeur utilise une table ASCII explicite, et un test le vérifie.
- **`Buffer.prototype.slice` ne copie pas** : sur un `Buffer` de Node, sous-classe de `Uint8Array`, `slice` renvoie
  une vue sur la même mémoire. La copie privée du secret utilise donc `Uint8Array.from`, qui copie toujours.
- **Types de WebCrypto** : avec TypeScript 6, `importKey` et `sign` attendent un `BufferSource` adossé à un
  `ArrayBuffer`. Le secret validé est donc typé `Uint8Array<ArrayBuffer>`, ce que garantit la copie faite par
  `createTotpParameters`.
- **Configuration ESLint** : un bloc qui redéfinit une règle remplace la liste du bloc général au lieu de la
  compléter. Les listes d'interdictions sont devenues des constantes partagées, et des fichiers sondes ont vérifié
  que rien ne s'était perdu.

## Conséquences

- Les phases 3 à 7 suivent ces conventions ; une dérogation passe par une nouvelle ADR.
- L'émetteur et le libellé d'un compte arrivent en phase 3, avec leurs règles de nettoyage : le fichier
  `otp-account.ts` du plan initial est devenu `otp-parameters.ts`, limité au calcul.
- Le code de `src/core/otp` n'entre dans l'extension livrée qu'en phase 5, quand le service worker l'utilise.
