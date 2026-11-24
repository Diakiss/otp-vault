# ADR-0003 — zxing-wasm comme décodeur QR unique

- **Statut** : acceptée. Remplace l'option du plan « BarcodeDetector natif, sinon zxing-wasm ».
- **Date** : 2026-11-24
- **Preuves** : [résultats automatisés](../phase-0/resultats-automatises.md)

## Contexte

L'import lit les QR « Transférer des comptes » de Google Authenticator, qui sont denses : avec nos fixtures
synthétiques (niveau de correction M, libellés longs), 10 comptes donnent un QR version 27 (125 × 125 modules)
et 20 comptes un QR version 39 (173 modules).
Le plan prévoyait `BarcodeDetector` (natif sous macOS, absent sous Windows et Linux) avec zxing-wasm en repli.

## Mesures (identiques dans Chrome 158 et Brave 157)

| Image synthétique | px/module | Natif (macOS) | zxing-wasm |
| --- | --- | --- | --- |
| 10 comptes, image nette | 8 | ✅ 16 à 20 ms | ✅ 8 ms |
| 10 comptes, écran filmé « moyen » | 3,84 | ✅ 23 ms | ✅ 8 ms |
| 20 comptes, écran filmé « moyen » | 2,77 | ❌ | ✅ 10 ms |
| Tous les lots, écran filmé « difficile » (flou fort, bruit, faible contraste) | 2,1 à 3,9 | ❌ | ❌ |
| Premier appel | — | 193 à 889 ms | 21 à 30 ms, chargement du `.wasm` compris |

**Caméra simulée** (getUserMedia dans un onglet d'extension, flux 1280 × 720) : le lot de 10 comptes est lu dès la
première image, en 153 à 173 ms ouverture de la caméra comprise. zxing traite une image en 8 à 32 ms.
Variante « difficile » : aucune lecture sur environ 300 images en 20 s, quel que soit le décodeur.

## Décision

- **Un seul décodeur** : zxing-wasm (build `reader`, version épinglée), sur toutes les plateformes, dans le thread
  principal de la page d'import.
- Le `.wasm` est embarqué et servi par l'extension (`locateFile` → `chrome.runtime.getURL(…)`).
- Options : `formats: ['QRCode']`, `tryHarder`, `tryRotate`, `tryDownscale`, `maxNumberOfSymbols: 1`.
- Caméra demandée en 1920 × 1080 (`ideal`, repli automatique) avec un guide de cadrage à l'écran : le QR doit
  occuper au moins la moitié de la hauteur de l'image, soit au moins 4 px par module pour un QR version 27 en 1080p.

## Pourquoi pas BarcodeDetector

Plus lent, moins robuste sur les QR denses, absent sous Windows et Linux, et c'est un second chemin de code à
maintenir et tester. Un décodeur unique donne un comportement identique partout et des tests reproductibles.

## Conséquences

- **Poids** : 947 Ko de `.wasm` (409 Ko compressé), chargé uniquement par la page d'import.
- **URL embarquée** : la bibliothèque contient en dur `https://fastly.jsdelivr.net/npm/zxing-wasm@…`, son chemin de
  chargement par défaut. Elle n'est jamais appelée : `locateFile` la remplace, et `connect-src 'self'` la bloquerait.
  Le contrôle CI « aucune URL distante dans le bundle » aura une exception documentée, limitée à cette chaîne.
- **CSP** : zxing-wasm n'utilise ni `eval` ni `new Function` (bundle analysé).
- **Ergonomie** : la lecture échoue en dessous d'environ 3 px par module. L'interface guide l'utilisateur (cadre,
  « approchez le téléphone ») et propose l'import par fichier ou par collage d'URI en repli.
- **À confirmer manuellement** : lecture d'un vrai écran de téléphone par une vraie webcam (moiré, mise au point, reflets).
