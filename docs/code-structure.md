# Architecture du code

Tout le code est dans `src/`. Il se range en **mécaniques** partagées et en **éléments** du
jeu qui les assemblent ([règles](#mécaniques-et-éléments)), sur le modèle [ECS](ecs.md) ; le
**monde** (le bureau, le purgatoire) et le **catalogue** (les tables qui réunissent tous les
éléments) ont chacun leur dossier. Les deux points d'entrée ne gardent que le câblage :
`client.ts` (navigateur) assemble les modules ([client](#le-client-assemblé)), `game.ts`
(serveur) tient l'état partagé des salles.

## Arborescence

| Dossier           | Contenu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/engine/`     | Rien de spécifique au jeu : `ecs/` (noyau sur bitECS), `physics/` (monde Rapier, requêtes, collisions), `net/` (protocole UDP, codecs de mouvements et de snapshots, horloge, interpolation), `render/` (renderer WebGPU, matériaux, rigs Meshy), `audio/` (bibliothèque Web Audio), `vector.ts` (opérations sur les vecteurs en tableaux), `clamp.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `src/common/`     | Utilisé par plusieurs mécaniques : échelle et unités, équilibrage, types partagés ; `server/`, le dossier d'une salle.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `src/elements/`   | Les objets du jeu par catégorie, un dossier par élément : sa recette, son modèle 3D, ses données générées. Aujourd'hui, chaque engin : sa recette (`src/elements/vehicles/<engin>/<engin>.recipe.ts`), que `VEHICLES` assemble, son modèle (`client/<engin>.view.ts`, que `vehicle-models.ts` assemble) et ses données Meshy (`<engin>.data.ts`) ; chaque défense (`src/elements/defenses/<défense>/`) : sa recette, sa vue et ses données, ses règles propres (bouche du flak lourd, géométrie du canon antichar, briques de la barricade) ; chaque espèce d'insecte : sa recette (`src/elements/creatures/<espèce>/<espèce>.recipe.ts`), que `SPECIES_RECIPES` assemble, sa vue et ses données Meshy (`client/`).                                                            |
| `src/mechanics/`  | Une mécanique par dossier (`flight`, `seating`, `machine-gun`, `builder`, `swarm`, `waves`, `bank`, `shop`, `sound`…), avec ses parties `client/` et `server/` : [règles](#mécaniques-et-éléments).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/world/`      | Les lieux, qui n'existent qu'une fois : `office/` (plans, décor, collisions, brouillard, lumières) et `purgatory/` (scène, nuages, presse-papiers). Ils peuvent placer un élément (Saint Pierre dans le purgatoire).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `src/catalog/`    | Les tables qui réunissent tous les éléments d'un genre : `vehicles.ts` (`VEHICLES`), `species.ts` (`SPECIES_RECIPES`), `turrets.ts`, `fixed-flak.ts`, `fortifications.ts`, `equipment.ts` (`EQUIPMENT`), `shop.ts` (`SHOP`, d'après l'offre `shop` des recettes), `ground-builds.ts` (`GROUND_BUILDS`, d'après l'offre `build`), `gun-muzzles.ts` (bouche de chaque canon lourd fixe), `vehicle-rigs.ts` (gréement physique de chaque type d'engin), `client/swarm-models.ts` (lot de modèles de chaque espèce de l'essaim), et côté client leurs modèles (`vehicle-models.ts`, `ground-models.ts`, `station-models.ts`, `insect-models.ts`, lots d'insectes, apparences des personnages, vignettes de la boutique). Seul endroit avec `world/` à importer plusieurs éléments. |
| `src/app/client/` | Point d'entrée navigateur (`boot.ts`, puis `client.ts`, qui assemble l'état, la scène `stage.ts` et les modules), HUD général, commandes, connexion, outils de debug, nouveautés.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `src/app/server/` | Point d'entrée Node (`index.js`), salles et règles (`game.ts`), sessions, service du client (`client-assets.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `src/index.html`  | Page d'entrée, compilée par Vite (`vite.config.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `scripts/`        | Outils hors jeu : importeurs d'assets (`import-*.py`, `rig-*.mjs`…), version (`build-info.ts`), site de doc, test de fumée Docker (`smoke-image.ts`), scénario navigateur (`e2e-browser-motion.mjs`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## Règles

- **Où mettre un fichier** : un comportement dans sa mécanique, ce qui n'appartient qu'à un
  objet du jeu dans son élément, un lieu dans `world/`, une table de tous les éléments d'un
  genre dans `catalog/` ; dans `client/` s'il touche au DOM, au rendu ou au son ; dans
  `common/` seulement s'il sert déjà à au moins deux mécaniques ; dans `engine/` s'il ne
  sait rien du jeu.
- **Dépendances** : `engine` n'importe du jeu que les types et l'échelle de `common/`
  (`types.ts`, `scale.ts`), et `vehicleMaxHP` dans la validation du mouvement relayé
  (`src/engine/net/network.ts`, exception à retirer) ; une mécanique importe `engine`,
  `common`, `world`, d'autres mécaniques et, pour l'instant, `catalog/` (à réduire) ; un
  élément n'importe jamais `catalog/` ; rien n'importe
  `app/`, sauf les tests qui font jouer une salle entière (`new Game()`). Le code partagé
  n'importe jamais un dossier `client/` : le serveur l'exécute.
- **Ce que le serveur partage** : le dossier d'une salle, son monde ECS et la forme de ses
  systèmes (`Room`, `RoomSystem`) sont dans `src/common/server/room.ts` ; les gardes des
  commandes reçues (`Received`, `isText`…, `requireGame`) dans `src/engine/net/`. Un système
  de mécanique ne connaît `Game` que par ce qu'il en déclare (`…Rules`) ; les commandes
  (`*.commands.ts`) aussi : mêlées à `Game`, elles le lisent par `this: …Rules`.
- **Ordre d'un pas** : côté serveur, `src/app/server/room-schedule.ts` (`ROOM_SCHEDULE`) range
  par phase les systèmes du pas d'une salle, sur son monde ECS ; côté client,
  `src/app/client/client-schedule.ts` (`createClientSchedule`) ceux d'une image.
- **Commandes** : les commandes qu'un joueur envoie à sa salle sont la table `COMMANDS`
  (`src/app/server/commands.ts`), un gestionnaire par chemin ; il répond tout de suite en
  renvoyant `{ reply }`, sinon l'état de la salle suit sa réponse ([état poussé](udp-server.md#état-poussé)).
- **Tests** : `<module>.test.mjs` à côté du module testé, trouvé par `node --test`.
- **Une petite mécanique** peut tenir dans un seul fichier : pas de découpage par principe.

## Mécaniques et éléments

- Une **mécanique** (`src/mechanics/<mécanique>/`) porte un comportement entier, partagé ou
  partageable : roues, siège, tourelle, constructeur… Elle ne connaît aucun élément.
- Un **élément** (`src/elements/<catégorie>/<élément>/`) est mince : sa recette, son modèle
  3D, ses données générées, et seulement ce qui n'existe que chez lui. Il ne s'appuie que sur
  des mécaniques, jamais sur un autre élément ni sur le catalogue qui l'assemble : la forme
  que remplit sa recette est un type de mécanique (`VehicleProfile`, `TurretSpec`,
  `SpeciesRecipe`). Les catégories ne portent aucun code ; un
  élément hybride va là où un joueur le chercherait.
- Un élément porte ses propres textes (son nom, dans sa recette), une mécanique les siens
  (ses lignes d'aide, dans sa part du HUD) : un texte vit avec ce qu'il décrit.
- Un élément varie par sa recette ; un texte ou un réglage qui ne diffère que pour un
  élément s'aligne plutôt sur sa mécanique ([note du chantier](tasks/refactoring.md#règles-du-chantier)).
- Le nom d'un fichier dit de quoi il parle, son suffixe quel rôle il joue ; `client/` et
  `server/` disent où il tourne :

| Suffixe          | Contient                                                                                  | Importe                   |
| ---------------- | ----------------------------------------------------------------------------------------- | ------------------------- |
| `.components.ts` | Les composants d'une mécanique (`defineComponent`, `Refs`) et leurs types, sans logique.  | `engine/ecs`              |
| `.system.ts`     | Un seul système, nommé par ce qu'il fait (`<action>.system.ts`).                          | composants, règles        |
| `.rules.ts`      | Des calculs purs, sans monde ECS (dégâts, braquage, coût).                                | règles                    |
| `.recipe.ts`     | La recette d'un élément : ses composants et leurs réglages, sans logique.                 | composants                |
| `.commands.ts`   | Ce qu'un joueur demande au serveur pour cette mécanique.                                  | composants, règles        |
| `.input.ts`      | Les touches que la mécanique lit (client).                                                | composants, règles        |
| `.view.ts`       | Le rendu (client) : modèle 3D et sa mise à jour depuis les composants.                    | composants, règles, Three |
| `.hud.ts`        | Sa part du HUD : ligne d'aide, ligne du panneau, munitions près du réticule.              | composants, règles        |
| `.ui.ts`         | Une interface DOM qui ne lit pas encore le monde ECS (banque, boutique, papiers).         | tout sauf `app/`          |
| `.physics.ts`    | Un corps Rapier et son pas (engin, décor, arène).                                         | composants, règles        |
| `.entities.ts`   | Les entités d'une mécanique dans le monde ECS d'une salle : création, recherche, retrait. | composants, règles        |
| `.frame.ts`      | Son pas par image côté client, en dehors des systèmes ECS (à transformer en systèmes).    | tout sauf `app/`          |
| `.sound.ts`      | Sons synthétisés et leur pilotage (client).                                               | composants, règles        |
| `.worker.ts`     | Le code d'un Web Worker.                                                                  | règles                    |
| `.data.ts`       | Données générées (modèles Meshy, mesures), jamais éditées à la main.                      | rien                      |
| `.test.mjs`      | Le test du fichier d'à côté.                                                              |                           |

`npm run check:structure` (dans `npm run check`) vérifie les suffixes dans les mécaniques et dans
`src/elements/`, qu'une mécanique n'importe aucun élément (ses tests le peuvent, pour éprouver
des éléments réels), qu'un élément n'importe aucun autre élément, qu'un rôle de données (composants, règles, recette, données générées) n'importe aucun
comportement, et partout que le code partagé n'importe aucun dossier `client/`.

## Le client assemblé

`client.ts` assemble le jeu côté navigateur dans un seul objet, `game`, et ne fait rien
d'autre : il crée l'état du client (`createClientState`, `src/app/client/client-state.ts`,
typé par `ClientState` : ce qui change, snapshot, salle, papiers…, et les conteneurs que
plusieurs modules partagent), puis la scène (`createStage`, `src/app/client/stage.ts` :
page, renderer, caméra, son, bureau et purgatoire, effets, modèles, vues de l'essaim et des
engins), puis chaque module dans l'ordre ; ce que renvoie chacun rejoint `game` (`install`,
qui refuse un nom déjà donné). Son type, `ClientGame`, est l'état et la somme de ces
renvois. Un module ne lit au démarrage que ce que les modules d'avant ont donné ; le reste,
il le lit quand il tourne. Une constante, un conteneur ou un bouton de la page qui ne sert
qu'à un module vit dans ce module, pas dans `game` ni dans `client.ts`. L'état du joueur
local (engin, siège, tourelle, à pied, points de vie, visées, vues) est dans `localPlayer`
(`LocalPlayer`). Ce qui n'a pas encore de type porte le nom `Untyped` (`any`), pour qu'on
le retrouve.

L'instantané d'une salle a un type partagé, `RoomSnapshot` (`src/common/room-snapshot.ts`) :
le serveur construit le sien contre ce type (`Game.roomSnapshot`), le client le lit tel quel
(`game.snap`, nul avant le premier). Ses parties sont typées dans leur mécanique (`Pilot`,
`VehicleRecord`, `Preparation`, `EquipmentStation`, `GroundDefenseSnapshot`…). Un module qui
le lit vérifie qu'il existe (`pilotOf(snapshot, id)` pour un joueur).

Un module client est une fabrique `create…(ctx)`, dans sa mécanique
(`src/mechanics/<mécanique>/client/`) ou dans `src/app/client/` pour le HUD général, les
commandes et la connexion. Il déclare son contexte (`export interface BoardingContext`) : les seuls membres de
`game` qu'il lit, typés, constantes et fonctions en `readonly`. `client.ts` lui passe `game`,
que le compilateur vérifie contre ce contexte ; le module le lit à chaque appel (`ctx.snap`,
`ctx.localPlayer`) et n'importe rien de `app/`. Une fonction qu'un autre module
fournit se type par renvoi à ce module (`readonly stationLabel: Boarding['stationLabel']`,
avec `export type Boarding = ReturnType<typeof createBoarding>`) plutôt que d'en recopier la
signature. Le test du module passe un contexte en valeurs simples.
Exemples : `src/mechanics/heavy-gun/client/explosion.view.ts` et
`src/mechanics/projectile/client/projectile-step.system.ts`, chacun avec son test. Le
[guide du développeur](developer-guide.md) suit pas à pas une fonctionnalité du clic au
serveur et retour.

## Qui fait autorité

| Acteur               | Responsabilités                                                                                                                                                                                                            |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navigateur du joueur | Sa physique (corps, engin piloté), ses visées, ses tirs (prédits, débités par lots) et les impacts qu'il déclare, y compris ceux des armes lourdes qu'il simule. Le joueur désigné simule les PNJ du purgatoire.           |
| Serveur              | Règles partagées : salles, vagues, sièges, argent, achats, contrats, stocks, dégâts appliqués, réapparition. Il simule aussi les insectes au sol, les tourelles automatiques, les engins sans pilote et les PNJ sans hôte. |
| Aucun anti-triche    | Voir [confiance envers les clients](trust-model.md).                                                                                                                                                                       |

Détails : [autorité et corps partagés](walking-network.md), [transport](udp-server.md).
Le serveur n'a ni base de données ni accès disque en jeu.
