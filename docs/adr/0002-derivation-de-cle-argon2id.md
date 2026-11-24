# ADR-0002 — Dérivation de clé : Argon2id (hash-wasm), m = 256 Mio, t = 3, p = 4

- **Statut** : acceptée
- **Date** : 2026-11-24
- **Preuves** : [résultats automatisés](../phase-0/resultats-automatises.md)

## Contexte

La phrase de passe maître protège le coffre contre le vol de fichiers (menace T1). La résistance du coffre dépend de
deux facteurs : l'entropie de la phrase de passe et le coût de chaque essai pour l'attaquant.
Le plan visait environ 1 s de calcul et proposait 64 Mio / t = 3 / p = 4, à calibrer.

## Mesures (Apple M1 Pro)

| Configuration | SW Chrome 158 | SW Brave 157 | Node 24 |
| --- | --- | --- | --- |
| Argon2id 19 Mio, t = 2, p = 1 (plancher OWASP) | 25 ms | 23 ms | 25 ms |
| Argon2id 64 Mio, t = 3, p = 4 (RFC 9106, option 2) | 137 ms | 128 ms | 139 ms |
| Argon2id 128 Mio, t = 5, p = 4 | — | — | 471 ms |
| **Argon2id 256 Mio, t = 3, p = 4** | **580 ms** | **558 ms** | 590 ms |
| Argon2id 512 Mio, t = 2, p = 4 | — | — | 817 ms |
| PBKDF2-SHA256, 600 000 itérations | 54 ms | 54 ms | 71 ms |

hash-wasm fonctionne sous la CSP stricte : seule `'wasm-unsafe-eval'` est nécessaire, aucun `eval` JavaScript.
L'allocation de 256 Mio dans le SW réussit dans les deux navigateurs.

## Décision

- **Algorithme** : Argon2id via `hash-wasm` (version épinglée), exécuté dans le SW.
- **Paramètres v1** : m = 262 144 Kio (256 Mio), t = 3, p = 4, sel aléatoire de 16 octets, clé de 32 octets.
  - Conforme à la RFC 9106 : à budget de temps donné, maximiser d'abord la mémoire.
    256 Mio / t = 3 coûte 25 % de temps de plus que 128 Mio / t = 5, pour deux fois plus de mémoire.
  - Environ 0,6 s sur ce Mac ; on estime 1,5 à 2 s sur une machine trois fois plus lente, ce qui reste acceptable pour un déverrouillage.
- **Paramètres stockés et versionnés** dans l'en-tête du coffre, contrôlés à la lecture :
  - plancher = RFC 9106, option 2 (m ≥ 64 Mio, t ≥ 3, p ≥ 1) : un coffre aux paramètres plus faibles est refusé (protection contre une dégradation) ;
  - plafond = m ≤ 1 Gio, t ≤ 10, p ≤ 8 (protection contre un déni de service mémoire).
- **Mise à niveau transparente** : si un coffre valide utilise des paramètres inférieurs aux paramètres courants,
  le déverrouillage suivant re-dérive la clé et ré-enveloppe la DEK.

## Alternatives écartées

- **PBKDF2-SHA256, 600 000 itérations** : natif et sans dépendance (54 ms), mais sans résistance mémoire,
  donc beaucoup moins coûteux pour un attaquant équipé de cartes graphiques.
- **64 Mio / t = 3 (plan initial)** : 137 ms seulement. On renoncerait à un facteur 4 de résistance sans gain perceptible.
- **Calibration automatique par machine** : paramètres différents d'un poste à l'autre et tests non déterministes,
  pour un gain faible sur des ordinateurs de bureau.

## Conséquences

- Le SW réserve jusqu'à 256 Mio pendant la dérivation. La mémoire WebAssembly ne rétrécit pas : elle est rendue
  quand le SW s'arrête (environ 30 s d'inactivité).
- Chaque déverrouillage coûte environ 0,6 s : l'interface affiche un indicateur d'attente.
- La sécurité réelle reste celle de la phrase de passe : le minimum de 14 caractères et la recommandation d'une
  phrase de 5 mots sont indispensables.
- Edge (non installé, donc non testé) : son mode de sécurité renforcée peut désactiver la compilation JIT,
  ce qui ralentirait fortement Argon2id. À mesurer avant tout usage d'Edge.
