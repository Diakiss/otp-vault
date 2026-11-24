# Phase 0 — résultats automatisés

> Fichier généré par `spikes/scripts/run-automated.ts` le 2026-11-24T08:02:52.591Z. Ne pas éditer à la main.

Machine : Apple M1 Pro, 32 Go, Darwin 27.2.0. Navigateurs pilotés en mode headless avec un profil temporaire isolé.

#### Référence hors navigateur (Node v24.8.0)

| Configuration | Médiane (ms) |
| --- | --- |
| Argon2id m=19Mio t=2 p=1 | 25 |
| Argon2id m=64Mio t=3 p=4 | 139 |
| Argon2id m=128Mio t=5 p=4 | 471 |
| Argon2id m=256Mio t=3 p=4 | 590 |
| Argon2id m=512Mio t=2 p=4 | 817 |
| PBKDF2-SHA256 600000 | 71 |

## Résultats par navigateur

### Google Chrome — Chrome/158.0.8127.36

Exécuté le 2026-11-24T07:59:26.105Z en 103 s. Extensions chargées : ✅. Erreurs : aucune

#### CSP

| Sonde | Contexte | Attendu | Observé |  | Détail |
| --- | --- | --- | --- | --- | --- |
| eval | page | bloqué | bloqué | ✅ | EvalError: Evaluating a string as JavaScript violates the following Content Security Poli… |
| new-function | page | bloqué | bloqué | ✅ | EvalError: Evaluating a string as JavaScript violates the following Content Security Poli… |
| fetch-uri-data | page | bloqué | bloqué | ✅ | TypeError: Failed to fetch |
| fetch-domaine-externe | page | bloqué | bloqué | ✅ | TypeError: Failed to fetch |
| fetch-ressource-extension | page | autorisé | autorisé | ✅ | exécuté sans erreur |
| wasm-compile | page | autorisé | autorisé | ✅ | exécuté sans erreur |
| trusted-types-innerHTML | page | bloqué | bloqué | ✅ | TypeError: Failed to set the 'innerHTML' property on 'Element': This document requires 'T… |
| script-inline | page | bloqué | bloqué | ✅ | TypeError: Failed to set the 'textContent' property on 'HTMLScriptElement': This document… |
| settimeout-chaine | page | bloqué | bloqué | ✅ | TypeError: Failed to execute 'setTimeout' on 'Window': This document requires 'TrustedScr… |
| image-uri-data | page | bloqué | bloqué | ✅ | Error: chargement de l'image refusé |
| worker-blob | page | bloqué | bloqué | ✅ | TypeError: Failed to construct 'Worker': This document requires 'TrustedScriptURL' assign… |
| eval | service-worker | bloqué | bloqué | ✅ | EvalError: Evaluating a string as JavaScript violates the following Content Security Poli… |
| new-function | service-worker | bloqué | bloqué | ✅ | EvalError: Evaluating a string as JavaScript violates the following Content Security Poli… |
| fetch-uri-data | service-worker | bloqué | bloqué | ✅ | TypeError: Failed to fetch |
| fetch-domaine-externe | service-worker | bloqué | bloqué | ✅ | TypeError: Failed to fetch |
| fetch-ressource-extension | service-worker | autorisé | autorisé | ✅ | exécuté sans erreur |
| wasm-compile | service-worker | autorisé | autorisé | ✅ | exécuté sans erreur |

Violations remontées par la page : `require-trusted-types-for → trusted-types-sink`, `require-trusted-types-for → trusted-types-sink`, `connect-src → data`, `connect-src → https://example.invalid/`, `require-trusted-types-for → trusted-types-sink`, `require-trusted-types-for → trusted-types-sink`, `require-trusted-types-for → trusted-types-sink`, `img-src → data`, `require-trusted-types-for → trusted-types-sink`

#### Décodage des images synthétiques

BarcodeDetector natif : disponible. Premier décodage zxing-wasm (chargement du .wasm inclus) : 20 ms.

| Image | px/module | Natif | zxing-wasm |
| --- | --- | --- | --- |
| ga-lot-5--net.png | 8 | ✅ 112 ms | ✅ 7 ms |
| ga-lot-5--ecran-moyen.png | 5.16 | ✅ 32 ms | ✅ 9 ms |
| ga-lot-5--ecran-difficile.png | 3.87 | ❌ (43 ms) | ❌ (11 ms) |
| ga-lot-10--net.png | 8 | ✅ 16 ms | ✅ 7 ms |
| ga-lot-10--ecran-moyen.png | 3.84 | ✅ 23 ms | ✅ 8 ms |
| ga-lot-10--ecran-difficile.png | 2.88 | ❌ (36 ms) | ❌ (7 ms) |
| ga-lot-20--net.png | 8 | ✅ 27 ms | ✅ 13 ms |
| ga-lot-20--ecran-moyen.png | 2.77 | ❌ (51 ms) | ✅ 10 ms |
| ga-lot-20--ecran-difficile.png | 2.08 | ❌ (35 ms) | ❌ (7 ms) |
| otpauth-unique--net.png | 8 | ✅ 12 ms | ✅ 2 ms |
| otpauth-unique--ecran-moyen.png | 9.8 | ✅ 15 ms | ✅ 7 ms |
| otpauth-unique--ecran-difficile.png | 7.35 | ✅ 12 ms | ✅ 8 ms |

#### Caméra simulée (getUserMedia dans un onglet d'extension)

| Vidéo | Demandé | Utilisé | Résultat | Délai (ms) | Images | ms/image | Résolution |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ga-lot-10--ecran-moyen.y4m | auto | natif | ✅ ga-lot-10 | 153 | 1 | 31 | 1280×720 |
| ga-lot-10--ecran-moyen.y4m | natif | natif | ✅ ga-lot-10 | 171 | 1 | 38 | 1280×720 |
| ga-lot-10--ecran-moyen.y4m | zxing | zxing | ✅ ga-lot-10 | 157 | 1 | 23 | 1280×720 |
| ga-lot-10--ecran-difficile.y4m | auto | natif | ❌ aucun QR lu en 20 s | — | 290 | 46 | 1280×720 |
| ga-lot-10--ecran-difficile.y4m | natif | natif | ❌ aucun QR lu en 20 s | — | 286 | 46 | 1280×720 |
| ga-lot-10--ecran-difficile.y4m | zxing | zxing | ❌ aucun QR lu en 20 s | — | 299 | 10 | 1280×720 |

#### Dérivation de clé dans le service worker

| Configuration | Chauffe (ms) | Médiane (ms) | Échantillons (ms) | Erreur |
| --- | --- | --- | --- | --- |
| Argon2id m=19 Mio t=2 p=1 | 27 | 25 | 25 / 25 / 25 | — |
| Argon2id m=64 Mio t=3 p=4 | 133 | 137 | 137 / 137 / 135 | — |
| Argon2id m=256 Mio t=3 p=4 | 583 | 580 | 583 / 580 / 578 | — |
| PBKDF2-SHA256 600000 itérations | 61 | 54 | 53 / 54 / 54 | — |

#### Messagerie externe (extension « attaquante »)

| Cible | Canal | Atteinte | Attendu |  | Détail |
| --- | --- | --- | --- | --- | --- |
| banc : externally_connectable { ids: [] } + écouteur externe | sendMessage | non | non | ✅ | Error: Could not establish connection. Receiving end does not exist. |
| banc : externally_connectable { ids: [] } + écouteur externe | connect | non | non | ✅ | Could not establish connection. Receiving end does not exist. |
| témoin ouvert : sans clé, avec écouteur externe | sendMessage | oui | oui | ✅ | {"reached":true,"from":"ibcppioiggcmmalnklapakgjbdnfohff"} |
| témoin ouvert : sans clé, avec écouteur externe | connect | oui | oui | ✅ | {"reached":true} |
| témoin silencieux : sans clé, sans écouteur externe | sendMessage | non | non | ✅ | Error: Could not establish connection. Receiving end does not exist. |
| témoin silencieux : sans clé, sans écouteur externe | connect | non | non | ✅ | Could not establish connection. Receiving end does not exist. |

Appels reçus par l'écouteur externe du banc : **0** (attendu : 0).

Page web hostile : `chrome.runtime` exposé = non ; lecture de `manifest.json` = refusé (TypeError: Failed to fetch) ; image de l'extension = refusée.

#### Cycle de vie MV3
- storage.session après arrêt forcé du worker : worker redémarré = oui, jeton conservé = oui ✅
- chrome.alarms à 30 s, worker arrêté juste après l'armement : déclenchée après 30 s, traitée par une nouvelle instance = oui ✅
- Redémarrage du navigateur : même ID d'extension = oui, storage.session vidé = oui, storage.local conservé = oui ✅

### Brave — Chrome/157.0.8103.79

Exécuté le 2026-11-24T08:01:09.101Z en 103 s. Extensions chargées : ✅. Erreurs : aucune

#### CSP

| Sonde | Contexte | Attendu | Observé |  | Détail |
| --- | --- | --- | --- | --- | --- |
| eval | page | bloqué | bloqué | ✅ | EvalError: Evaluating a string as JavaScript violates the following Content Security Poli… |
| new-function | page | bloqué | bloqué | ✅ | EvalError: Evaluating a string as JavaScript violates the following Content Security Poli… |
| fetch-uri-data | page | bloqué | bloqué | ✅ | TypeError: Failed to fetch |
| fetch-domaine-externe | page | bloqué | bloqué | ✅ | TypeError: Failed to fetch |
| fetch-ressource-extension | page | autorisé | autorisé | ✅ | exécuté sans erreur |
| wasm-compile | page | autorisé | autorisé | ✅ | exécuté sans erreur |
| trusted-types-innerHTML | page | bloqué | bloqué | ✅ | TypeError: Failed to set the 'innerHTML' property on 'Element': This document requires 'T… |
| script-inline | page | bloqué | bloqué | ✅ | TypeError: Failed to set the 'textContent' property on 'HTMLScriptElement': This document… |
| settimeout-chaine | page | bloqué | bloqué | ✅ | TypeError: Failed to execute 'setTimeout' on 'Window': This document requires 'TrustedScr… |
| image-uri-data | page | bloqué | bloqué | ✅ | Error: chargement de l'image refusé |
| worker-blob | page | bloqué | bloqué | ✅ | TypeError: Failed to construct 'Worker': This document requires 'TrustedScriptURL' assign… |
| eval | service-worker | bloqué | bloqué | ✅ | EvalError: Evaluating a string as JavaScript violates the following Content Security Poli… |
| new-function | service-worker | bloqué | bloqué | ✅ | EvalError: Evaluating a string as JavaScript violates the following Content Security Poli… |
| fetch-uri-data | service-worker | bloqué | bloqué | ✅ | TypeError: Failed to fetch |
| fetch-domaine-externe | service-worker | bloqué | bloqué | ✅ | TypeError: Failed to fetch |
| fetch-ressource-extension | service-worker | autorisé | autorisé | ✅ | exécuté sans erreur |
| wasm-compile | service-worker | autorisé | autorisé | ✅ | exécuté sans erreur |

Violations remontées par la page : `require-trusted-types-for → trusted-types-sink`, `require-trusted-types-for → trusted-types-sink`, `connect-src → data`, `connect-src → https://example.invalid/`, `require-trusted-types-for → trusted-types-sink`, `require-trusted-types-for → trusted-types-sink`, `require-trusted-types-for → trusted-types-sink`, `img-src → data`, `require-trusted-types-for → trusted-types-sink`

#### Décodage des images synthétiques

BarcodeDetector natif : disponible. Premier décodage zxing-wasm (chargement du .wasm inclus) : 19 ms.

| Image | px/module | Natif | zxing-wasm |
| --- | --- | --- | --- |
| ga-lot-5--net.png | 8 | ✅ 104 ms | ✅ 7 ms |
| ga-lot-5--ecran-moyen.png | 5.16 | ✅ 28 ms | ✅ 9 ms |
| ga-lot-5--ecran-difficile.png | 3.87 | ❌ (41 ms) | ❌ (10 ms) |
| ga-lot-10--net.png | 8 | ✅ 15 ms | ✅ 7 ms |
| ga-lot-10--ecran-moyen.png | 3.84 | ✅ 23 ms | ✅ 8 ms |
| ga-lot-10--ecran-difficile.png | 2.88 | ❌ (33 ms) | ❌ (7 ms) |
| ga-lot-20--net.png | 8 | ✅ 28 ms | ✅ 13 ms |
| ga-lot-20--ecran-moyen.png | 2.77 | ❌ (51 ms) | ✅ 10 ms |
| ga-lot-20--ecran-difficile.png | 2.08 | ❌ (37 ms) | ❌ (7 ms) |
| otpauth-unique--net.png | 8 | ✅ 13 ms | ✅ 2 ms |
| otpauth-unique--ecran-moyen.png | 9.8 | ✅ 16 ms | ✅ 7 ms |
| otpauth-unique--ecran-difficile.png | 7.35 | ✅ 12 ms | ✅ 7 ms |

#### Caméra simulée (getUserMedia dans un onglet d'extension)

| Vidéo | Demandé | Utilisé | Résultat | Délai (ms) | Images | ms/image | Résolution |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ga-lot-10--ecran-moyen.y4m | auto | natif | ✅ ga-lot-10 | 160 | 1 | 30 | 1280×720 |
| ga-lot-10--ecran-moyen.y4m | natif | natif | ✅ ga-lot-10 | 173 | 1 | 33 | 1280×720 |
| ga-lot-10--ecran-moyen.y4m | zxing | zxing | ✅ ga-lot-10 | 166 | 1 | 31 | 1280×720 |
| ga-lot-10--ecran-difficile.y4m | auto | natif | ❌ aucun QR lu en 20 s | — | 295 | 46 | 1280×720 |
| ga-lot-10--ecran-difficile.y4m | natif | natif | ❌ aucun QR lu en 20 s | — | 289 | 46 | 1280×720 |
| ga-lot-10--ecran-difficile.y4m | zxing | zxing | ❌ aucun QR lu en 20 s | — | 299 | 10 | 1280×720 |

#### Dérivation de clé dans le service worker

| Configuration | Chauffe (ms) | Médiane (ms) | Échantillons (ms) | Erreur |
| --- | --- | --- | --- | --- |
| Argon2id m=19 Mio t=2 p=1 | 26 | 23 | 23 / 24 / 23 | — |
| Argon2id m=64 Mio t=3 p=4 | 126 | 128 | 128 / 129 / 127 | — |
| Argon2id m=256 Mio t=3 p=4 | 554 | 558 | 564 / 558 / 545 | — |
| PBKDF2-SHA256 600000 itérations | 60 | 54 | 54 / 53 / 54 | — |

#### Messagerie externe (extension « attaquante »)

| Cible | Canal | Atteinte | Attendu |  | Détail |
| --- | --- | --- | --- | --- | --- |
| banc : externally_connectable { ids: [] } + écouteur externe | sendMessage | non | non | ✅ | Error: Could not establish connection. Receiving end does not exist. |
| banc : externally_connectable { ids: [] } + écouteur externe | connect | non | non | ✅ | Could not establish connection. Receiving end does not exist. |
| témoin ouvert : sans clé, avec écouteur externe | sendMessage | oui | oui | ✅ | {"reached":true,"from":"ibcppioiggcmmalnklapakgjbdnfohff"} |
| témoin ouvert : sans clé, avec écouteur externe | connect | oui | oui | ✅ | {"reached":true} |
| témoin silencieux : sans clé, sans écouteur externe | sendMessage | non | non | ✅ | Error: Could not establish connection. Receiving end does not exist. |
| témoin silencieux : sans clé, sans écouteur externe | connect | non | non | ✅ | Could not establish connection. Receiving end does not exist. |

Appels reçus par l'écouteur externe du banc : **0** (attendu : 0).

Page web hostile : `chrome.runtime` exposé = non ; lecture de `manifest.json` = refusé (TypeError: Failed to fetch) ; image de l'extension = refusée.

#### Cycle de vie MV3
- storage.session après arrêt forcé du worker : worker redémarré = oui, jeton conservé = oui ✅
- chrome.alarms à 30 s, worker arrêté juste après l'armement : déclenchée après 30.1 s, traitée par une nouvelle instance = oui ✅
- Redémarrage du navigateur : même ID d'extension = oui, storage.session vidé = oui, storage.local conservé = oui ✅
