# i am a moucheron

Jeu coopératif multijoueur de combat aérien miniature dans un bureau. Les joueurs
courent entre les appareils, signent leur paperasse, défendent la poubelle contre
des vagues d’insectes et passent chez Saint Pierre après leur mort.

## Reprendre le projet

1. [AGENTS.md](AGENTS.md) : règles de travail (agents et humains).
2. [CONTRIBUTING.md](CONTRIBUTING.md) : parcours d'une contribution sur GitHub.
3. [Guide du développeur](docs/developer-guide.md) : où ranger un fichier, comment coder,
   le trajet d'une fonctionnalité et des exemples à suivre.
4. [Gameplay](docs/gameplay.md), [carte du code](docs/code-structure.md) et
   [exploitation](docs/operations.md) selon la tâche.

Les tâches ouvertes vivent dans les issues GitHub, et un chantier de plusieurs sessions dans
sa [note de reprise](docs/tasks/README.md) ; l’historique est dans Git. Le dépôt
est la référence : en cas d'écart, le code fait foi.

## Stack et démarrage

TypeScript à types effacés ([fonctionnement](docs/typescript.md)), client regroupé par Vite ;
Three.js r187 (WebGPU) ;
physique Rapier ; modèles procéduraux et Meshy embarqués ; décor du Cartoon Office Pack de
BloxBits (acheté, réservé à ce jeu : [licence](src/world/office/client/office-pack-LICENSE.md)) ; sons Web
Audio. Le serveur Node garde tout **en RAM**, sans base de données : un redémarrage efface
les parties. Les joueurs rejoignent des salles Colyseus en WebTransport sur UDP (mouvements en
datagrammes, commandes et état de la salle fiables) ; un navigateur ou un réseau sans
WebTransport joue par un WebSocket. Aucun gameplay ne passe en HTTP.

```sh
npm ci
npm start      # Node 22.18+ ; HTTP sur le port 3000, WebTransport sur UDP 4433
npm run dev    # serveur de développement, client rechargé à chaud
npm run check  # format, types, tests, liens de la doc et rangement des fichiers
```

Variables et déploiement réseau : [serveur et réseau](docs/networking.md). Contrôles,
CI et déploiement automatique depuis `main` : [exploitation](docs/operations.md).

## Documentation

Elle se lit aussi sur le site <https://simonjamain.github.io/i-am-a-moucheron/>, généré
depuis ce dépôt ([fonctionnement](docs/site.md)). Les constantes et commandes exactes
restent dans le code et `package.json`.

**Jeu** — [gameplay](docs/gameplay.md) · [commandes](docs/controls.md) ·
[vagues, puissance et magasin](docs/progression.md) · [bestiaire](docs/enemy-bestiary.md) ·
[nuées](docs/dense-swarms.md) · [plans de bureau](docs/office-layouts.md)

**Règles détaillées** — [caisse, achats et services](docs/economy.md) · [banque](docs/bank.md) ·
[dossiers, réserves et livraisons](docs/logistics-contracts.md) ·
[combat, PV et sièges](docs/combat-worlds.md) · [flotte, échelle et armement](docs/scale-fleet-weapons.md) ·
[H2 et DCA mobile](docs/support-vehicles.md) · [tourelle Gatling](docs/gatling-turret.md) ·
[projectiles](docs/projectiles.md) ·
purgatoire ([file](docs/purgatory-queue.md), [ciel](docs/purgatory-sky.md), [décor](docs/purgatory-scene.md)) ·
[mode debug](docs/laboratory.md)

**Architecture** — [guide du développeur](docs/developer-guide.md) ·
[carte du code](docs/code-structure.md) · [ECS](docs/ecs.md) · [confiance envers les clients](docs/trust-model.md) ·
[autorité et corps partagés](docs/walking-network.md) · [serveur et réseau](docs/networking.md) ·
physique ([Rapier](docs/physics-engine.md), [avions](docs/plane-physics.md),
[hélicoptères](docs/heli-physics.md), [rubans d'air](docs/air-ribbons.md),
[collisions](docs/collisions.md), [insectes](docs/insects-rapier.md),
[affichage debug](docs/physics-debug.md)) ·
[performances](docs/performance.md) · [TypeScript](docs/typescript.md) ·
[ajouter du contenu](docs/adding-content.md)

**Rendu, son et modèles** — [direction artistique](docs/art-direction.md) ·
[règles d’interface](docs/ui-guidelines.md) · [écran de chargement](docs/loading-screen.md) ·
[WebGPU](docs/webgpu.md) ·
[éclairage et ombres](docs/office-lighting.md) · [audio](docs/audio.md) ·
[pipeline des assets 3D](docs/asset-pipeline.md) · [catalogue des modèles](docs/models.md)

**Contribution** — [exploitation et vérifications](docs/operations.md) · [Docker](docs/docker.md) ·
[version et nouveautés](docs/changelog.md) · [site](docs/site.md) ·
[notes de reprise](docs/tasks/README.md) (en cours : [refactoring](docs/tasks/refactoring.md))
