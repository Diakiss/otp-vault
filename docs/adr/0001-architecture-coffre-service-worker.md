# ADR-0001 — Le service worker est le seul détenteur de la clé du coffre

- **Statut** : acceptée
- **Date** : 2026-11-24
- **Preuves** : [résultats automatisés](../phase-0/resultats-automatises.md), Chrome 158 et Brave 157

## Contexte

Manifest V3 impose un service worker (SW) éphémère : le navigateur l'arrête après environ 30 s sans événement.
Il faut pourtant :

- garder le coffre déverrouillé entre deux ouvertures de la popup, sans jamais écrire la clé sur disque ;
- verrouiller automatiquement (inactivité, verrouillage de la session de l'ordinateur) ;
- réduire au minimum le code qui manipule des secrets.

## Décision

1. Le SW est le **seul** composant qui détient la clé de données (DEK), déchiffre le coffre et calcule les codes.
   Les pages ne reçoivent que `{ id, émetteur, libellé, code, échéance }`. Seule la page d'import transmet des secrets, une fois.
2. Coffre déverrouillé = DEK présente dans `chrome.storage.session` (mémoire vive uniquement).
   Le coffre chiffré vit dans `chrome.storage.local`. Le SW ne conserve aucun état dans ses variables globales.
3. Verrouillage automatique par `chrome.alarms` (granularité de 30 s) et `chrome.idle`.
   Tous les écouteurs sont enregistrés au premier niveau du SW.
4. Surface d'attaque fermée :
   - `externally_connectable: { "ids": [] }` ;
   - **aucun** écouteur `onMessageExternal` ni `onConnectExternal` ;
   - aucun content script, aucune `web_accessible_resources`, aucune `host_permissions` ;
   - routeur interne qui vérifie `sender.id`, `sender.origin` et `sender.url`, puis valide chaque message.
5. CSP commune aux pages et au SW :
   `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; connect-src 'self'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'`

## Vérifications de la phase 0 (identiques dans Chrome 158 et Brave 157)

| Hypothèse | Résultat |
| --- | --- |
| `storage.session` survit à l'arrêt forcé du SW | ✅ nouvelle instance, jeton conservé |
| Au redémarrage du navigateur : `storage.session` vidé, `storage.local` conservé, même ID | ✅ |
| Une alarme de 30 s réveille un SW arrêté | ✅ déclenchée après 30,0 à 30,1 s, traitée par une nouvelle instance |
| `externally_connectable: { ids: [] }` bloque à lui seul, même si un écouteur externe existe | ✅ 0 appel reçu ; `sendMessage` et `connect` échouent |
| Sans cette clé ni écouteur externe, une autre extension ne joint pas non plus le SW | ✅ seconde ligne de défense |
| Témoin positif (sans clé, avec écouteur) joignable | ✅ la méthode de test est valide |
| Une page web ne voit pas `chrome.runtime` et ne lit aucune ressource de l'extension | ✅ |
| CSP appliquée aux pages **et** au SW | ✅ 17 sondes sur 17 |
| Trusted Types effectif | ✅ `innerHTML`, texte de `<script>`, `setTimeout(chaîne)`, `new Worker(url)` refusés |

## Conséquences

**Positives**

- Un seul module à auditer pour la cryptographie et le verrouillage.
- Rouvrir la popup avant l'expiration du délai ne redemande pas la phrase de passe.
- Fermer le navigateur verrouille le coffre sans code supplémentaire.

**Contraintes pour l'implémentation**

- Trusted Types interdit toute écriture de HTML par chaîne : l'interface (Preact) ne doit jamais utiliser
  `dangerouslySetInnerHTML`. Une règle ESLint l'interdit, et un test E2E échouerait de toute façon.
- Trusted Types bloque aussi `new Worker(url)` : pas de Web Worker. Sans conséquence, car zxing décode une image
  720p en 8 à 32 ms dans le thread principal (ADR-0003).
- La granularité de 30 s des alarmes rend l'auto-verrouillage exact à 30 s près, ce qui est acceptable.
- La DEK placée dans `storage.session` réside dans la mémoire du navigateur : un malware local capable de lire
  cette mémoire l'obtient. C'est la menace T2 du modèle de menaces, déjà reconnue comme non couvrable.

**À confirmer manuellement** : l'événement `idle` → `locked` au verrouillage de la session macOS, qu'on ne peut pas simuler en headless.
