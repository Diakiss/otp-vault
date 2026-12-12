# Politique de sécurité

## Versions prises en charge

| Version | Prise en charge |
| --- | --- |
| 1.4.x | ✅ |
| 1.3.x : remplacée par la 1.4.0, qui garde le coffre à la mise à jour | ❌ |
| 1.2.x : remplacée par la 1.3.0, qui garde le coffre à la mise à jour | ❌ |
| 1.1.x : remplacée par la 1.2.0, qui garde le coffre à la mise à jour | ❌ |
| 1.0.0, sans tag : refuse les exports des versions récentes de Google Authenticator | ❌ |
| Versions antérieures (phases de développement) | ❌ |

## Signaler une faille

Merci de **ne pas ouvrir de ticket public** pour une faille. Signalez-la en privé au mainteneur du dépôt, par
exemple par le signalement privé de vulnérabilités de GitHub s'il est activé, en indiquant :

- la version (`version` du manifest) et le navigateur ;
- la menace concernée, d'après le [modèle de menaces](docs/modele-de-menaces.md) ;
- les étapes pour reproduire, avec des données synthétiques uniquement : **jamais un vrai export de Google
  Authenticator ni un vrai secret**.

## Périmètre

Font partie du périmètre : le coffre chiffré, la sauvegarde chiffrée et son rappel, le déverrouillage par empreinte, la messagerie
entre les pages et le service worker, l'analyse des imports, l'interface, le paquet et sa reproductibilité.

Sont hors du périmètre, car reconnus comme impossibles à couvrir (voir le modèle de menaces) :

- un logiciel malveillant actif sur l'ordinateur (T2) ;
- l'hameçonnage en temps réel d'un code (T10) ;
- un navigateur ou un système déjà compromis, ou une session laissée ouverte.

## Vérifier une version

Le paquet est reproductible : `npm run package` donne, pour un même code, la même empreinte SHA-256 que celle
annoncée dans le tag de la version (`git show v1.4.0`). La [liste de contrôle de sécurité](docs/liste-de-controle-securite.md)
décrit ce qui a été vérifié pour cette version.
