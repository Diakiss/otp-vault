# ADR-0004 — Distribution : extension non empaquetée avec une `key` fixe

- **Statut** : acceptée
- **Date** : 2026-11-24

## Contexte

Usage personnel dans Chrome et Brave (Edge éventuellement). Le plan recommandait le mode non empaqueté plutôt que
le Chrome Web Store : aucune mise à jour silencieuse possible, aucun compte tiers dans la boucle.

## Constats de la phase 0

- **Chrome 158 ignore `--load-extension`** (vérifié), alors que Brave 157 l'accepte encore. En automatisation,
  l'installation passe par le protocole de débogage (`Extensions.loadUnpacked`, avec `--remote-debugging-pipe` et
  `--enable-unsafe-extension-debugging`), qui fonctionne dans les deux navigateurs.
- L'ID d'une extension non empaquetée **sans** `key` est dérivé de son chemin absolu. Même chemin, même ID après
  redémarrage (vérifié). Mais **déplacer ou renommer le dossier change l'ID, et le coffre, rangé sous cet ID,
  devient inaccessible**.
- `storage.local` survit au redémarrage du navigateur (vérifié).

## Décision

1. Distribuer l'extension non empaquetée (mode développeur, « Charger l'extension non empaquetée »), dans chaque navigateur.
2. Fixer l'ID avec le champ `key` du manifest (clé publique RSA). La clé privée reste **hors du dépôt** : elle ne
   servira que pour signer un jour un CRX ou activer les « Verified CRX uploads » du Chrome Web Store.
3. Mettre à jour = reconstruire, puis « Recharger » dans la page des extensions. Jamais de mise à jour automatique.

## Conséquences

- Phase 1 : générer la paire RSA, inscrire la clé publique dans le manifest, documenter la procédure.
- En mode non empaqueté, le navigateur ne vérifie pas l'intégrité des fichiers : un malware local pourrait les
  modifier. Ce cas relève de la menace T2, déjà reconnue comme non couvrable.
- Un coffre par navigateur, car le stockage est séparé. Désinstaller l'extension efface son coffre.
- Edge n'est pas installé sur ce poste : même moteur, mais non testé.
