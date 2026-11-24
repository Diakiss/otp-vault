# Phase 0 — vérifications manuelles

Quatre points échappent à l'automatisation : une vraie webcam face à un vrai écran, l'invite d'autorisation de la
caméra, le verrouillage de la session macOS et l'arrêt naturel du service worker. Compter environ 10 minutes par navigateur.

> ⚠️ Ne jamais utiliser un vrai export Google Authenticator avec ce banc. Toutes les vérifications se font avec
> l'image synthétique fournie, dont les secrets sont factices.

## Préparation (une seule fois)

1. Construire le banc si nécessaire : `cd spikes && npm ci && npm run fixtures && npm run build`.
2. Transférer sur le téléphone l'image synthétique `spikes/out/fixtures/ga-lot-10--net.png` (par AirDrop, par exemple).

## Pour chaque navigateur : Chrome, Brave, et Edge s'il est installé

### 1. Charger l'extension de test

- Ouvrir `chrome://extensions` (Brave : `brave://extensions`, Edge : `edge://extensions`).
- Activer le **mode développeur**, cliquer sur **Charger l'extension non empaquetée** et choisir le dossier `spikes/dist/spike`.
- ✅ Attendu : « OTP Vault — banc d'essai phase 0 » apparaît, sans erreur.

### 2. Diagnostics

- Cliquer sur l'icône de l'extension (menu « puzzle » de la barre d'outils) : la page de diagnostic s'ouvre.
- Cliquer sur **Lancer tous les tests** (30 à 60 s), puis sur **Copier le rapport**, et coller le rapport dans la conversation.
- ✅ Attendu : CSP 17/17 conformes, aucune erreur.

### 3. Caméra réelle

- Cliquer sur **Ouvrir le test caméra**, choisir le décodeur **Automatique**, puis **Démarrer la caméra**.
- Noter la forme de l'invite d'autorisation, puis autoriser la caméra.
- Afficher l'image synthétique en plein écran sur le téléphone et la présenter à la webcam, entre 15 et 25 cm.
- ✅ Attendu : « QR lu en … ms », correspondance `ga-lot-10`, voyant de la caméra éteint juste après la lecture.
- Recommencer avec le décodeur **zxing-wasm**, puis copier les deux blocs « Résultat » dans la conversation.

### 4. Arrêt naturel du service worker

- Sur la page de diagnostic, cliquer sur **Écrire un jeton**, ne plus toucher l'extension pendant au moins 45 s,
  puis cliquer sur **Vérifier**.
- ✅ Attendu : « Service worker redémarré … et jeton conservé ».

### 5. Verrouillage de la session

- Verrouiller l'écran (**Ctrl + Cmd + Q**), attendre 20 s, puis déverrouiller.
- Sur la page de diagnostic, cliquer sur **Rafraîchir les événements**.
- ✅ Attendu : un événement `locked`, puis `active`.

### 6. Nettoyage

- Supprimer l'extension de test depuis la page des extensions : son stockage et l'autorisation caméra disparaissent avec elle.

## Tableau de résultats

| Navigateur | Diagnostics | Invite caméra | Caméra (auto) | Caméra (zxing) | Session | Verrouillage |
| --- | --- | --- | --- | --- | --- | --- |
| Chrome | | | | | | |
| Brave | | | | | | |
| Edge | | | | | | |
