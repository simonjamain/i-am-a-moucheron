# Refactoring — un seul modèle ECS, rangé par domaine

Les fonctionnalités sont gelées jusqu'à la fin du chantier. On va au plus efficace :
casser temporairement est permis, garder deux façons de faire ne l'est pas.

## Décisions

- **Tests** : seuls restent ceux qui couvrent un comportement invisible en jouant (moteur
  ECS, réseau, physique, règles). Plus de tests sur le texte du code ni sur des valeurs de
  réglage. Lanceur standard `node --test`.
- **Pas de cliquet** ni de quota automatique : on guide par la structure, un exemple et des
  instructions courtes. Si ça ne suffit pas, on revoit le cadre, pas les contrôles.
- **Bundler standard (Vite)** pour le client, à la place de l'assembleur maison
  (`scripts/assemble.mjs`, liste manuelle de modules, imports réécrits, assets embarqués en
  chaînes dans `server/assets.js`). Le serveur reste exécuté par Node sans compilation.
- **Domaine d'abord**, en anglais. Le bundler fait respecter la frontière : le build
  client échoue si le point d'entrée client importe du code serveur.
- **Textes joueur** en français, regroupés par domaine (`<domaine>/client/messages.ts`) au
  fil du refactoring, pour une traduction ultérieure.

## Arborescence

Voir [architecture](../code-structure.md).

## Étapes

1. **Table rase** (fait) : 214 → 40 tests, `node --test`, CI en un seul job requis
   (`Docker build`, qui lance aussi `npm run check` et `npm run e2e`), instructions réécrites (`AGENTS.md`, `CONTRIBUTING.md`).
2. **Vite** (fait) : remplace l'assembleur ; `three`, `bitecs` et Rapier depuis npm,
   `vendor/` supprimé ; le serveur sert `dist/` en production (`src/app/server/client-assets.ts`)
   et passe par Vite en développement ; l'aperçu `ui-review.html` est abandonné.
3. **Grand déplacement** (fait) : 306 fichiers rangés par domaine par script (`git mv` puis
   réécriture des chemins) ; `server/` absorbé dans `src/app/server/` et les `*/server/` ;
   tests à côté de leur module. Arborescence et règles : [architecture](../code-structure.md).
   Le classement client/partagé est automatique (DOM, rendu, utilisé par le serveur) :
   à corriger au fil du découpage.
4. **Cadre** (fait) : recette d'une entité dans [ECS](../ecs.md), exemple de référence `vehicles/`
   nettoyé (composants transverses `Transform`, `Motion`, `Authority` vers `engine/ecs/`).
5. **Découpage par domaine** de `client.js` et `src/app/server/game.js` (détail ci-dessous).

## Étape 5 : état des lieux et méthode

Mesures au départ : `client.js` fait 7 248 lignes, avec 59 `let` de module, 183 fonctions,
218 accès DOM `$()` et 139 branches `kind ===` / `type ===`. `game.js` fait 2 832 lignes,
75 méthodes et 32 branches. Le reste du code TypeScript compte 218 branches. Plus gros
morceaux de `client.js` : `accept` (application d'un snapshot, 358 lignes), `updateVehicles`
(305), `updateOthers` (275), `physics` (270), le clavier (218), `frame` (189),
`updateContextHUD` (184).

Le vrai verrou, ce sont les 59 variables de module partagées par toutes les fonctions : on ne
peut rien extraire sans les emporter avec soi. Méthode proposée, une PR par domaine :

1. **L'état passe dans le monde ECS du client.** Ce qui décrit une entité (mon engin, les
   autres joueurs, les stations, les ennemis) devient des entités et des composants ; ce qui
   reste propre au joueur local (siège, vues, visée) va dans un seul objet `LocalPlayer`
   passé aux systèmes, et non plus dans des `let` de module.
2. **Chaque domaine sort de `client.js` dans `src/<domaine>/client/`** sous forme de systèmes
   (`(monde, dt, contexte)`) déclarés dans `src/app/client/schedule.ts` ; `frame` se réduit
   à faire tourner ce schedule.
3. **Ordre** : engins (piloté puis distants : `updateVehicles`, `physics`, `updateOthers`),
   puis combat (`stepProjectileSlice`, `bullet`, `explosion`, armes lourdes), créatures
   (`enemies`, chutes), purgatoire, économie (papier, livraisons) ; HUD et clavier en
   dernier, une fois l'état sorti.
4. **Côté serveur**, même chose pour `game.js` : chaque domaine devient des systèmes dans le
   monde de la salle, sur le modèle de `vehicles/server/ecs-host.ts`.

À valider avant de commencer : un engin piloté côté client se vérifie en jouant (sensations,
transfert d'autorité), ce qu'un test automatique ne prouve pas.

## Dette connue

- **Noms d'une lettre** (règle « Noms parlants » d'`AGENTS.md`) : 32 % des déclarations de
  `src/` en avaient une ou deux ; 27 % après les passes automatiques : `r`/`p`/`b` des fonctions
  de salle → `room`/`player`/`body` (ou `request`), variables de boucle et de rappel nommées
  d'après leur collection (`pilot`, `vehicle`, `structure`…, `pilotIndex`), `catch` → `error`,
  écouteurs → `event`, paramètres `dt` → `deltaSeconds`. Le reste (index de boucles comptées,
  `v`, `a`, `s`…) demande de lire le code : à renommer module par module, avec son typage.
  `x`, `y`, `z` restent (convention universelle). Champs du protocole (`p`, `q`, `v`…) : en
  dernier, en une PR qui mesure la taille des messages JSON avant et après (le relais binaire
  des mouvements n'envoie pas les noms).
- **Typage des modules extraits** : tous passent `tsc`, mais lâchement (le serveur moins,
  voir 6b) : paramètres et
  contexte `ctx` en `any` (`annotate-any.mjs`), `this: any` sur les méthodes de `Game`
  déplacées, quelques objets littéraux en `Record<string, any>`. Les vrais types viendront
  avec leur passage en systèmes ECS (composants typés au lieu de `ctx`). Le typage a déjà
  révélé deux arguments morts, retirés : un troisième argument à `vehicleAccess` (client et
  serveur) et un `captured` toujours `undefined` dans le maillage pair-à-pair.
- `src/app/server/udp-native.test.mjs` a échoué deux fois sur la suite complète, sans trace ;
  cause probable : ses plages UDP fixes (comme celles de `tcp-fallback` et `udp-mux`) étaient
  dans la plage éphémère de Linux, où un socket client d'un autre test peut les prendre. Elles
  sont passées sous 32768 ; à surveiller.
- Les pages de `docs/` citent encore environ 90 scripts de test supprimés à l'étape 1 (texte,
  pas des liens) : à reprendre page par page au fil du découpage par domaine.
- Défauts révélés par le typage, non corrigés (`PurchaseUI.open`…) : historique Git de
  l'ancienne note `docs/tasks/typescript-migration.md`.

## État

Étape 5, fait :

- 5a (#391) : un seul moteur de vol, Rapier ; ancien pas de secours et 22 imports morts retirés.
- 5b (#392) : l'engin piloté, terrestre ou aérien, est une entité du monde ECS du client
  (composant `Piloting` pour les aéronefs), aujourd'hui dans `FleetView` (5r).
- 5c : animation du train roulant sortie de `updateOthers`
  (`src/vehicles/client/running-gear.ts`).
- 5d : pas des projectiles (`src/combat/client/projectile-step.ts`) et rejeu des tirs des
  autres joueurs (`src/combat/client/remote-shots.ts`) sortis de `client.js`, avec un contexte
  à accesseurs ; plus aucun test ne lit le texte de `client.js`. Explosion d'obus
  (`src/combat/client/explosion.ts`, avec test).
- 5e : `localPlayer` regroupe l'état du joueur local (`vehicle`, `seat`, `turret`, `onFoot`,
  `respawnAt`, `hp`, `landed`, `gas`, `wing`, `engine`, `heliCollective`, `heliRotorPower`,
  `cooldown`, `shooting`, `damageCd`), 658 références converties par un codemod sur l'AST
  (parseur de rolldown, `rolldown/experimental`).

Prochaines tranches, dans l'ordre :

1. **Engins distants** (fait en 5q) : une entité par engin du snapshot dans le monde
   d'affichage du client (`src/vehicles/client/fleet-view.ts`), composants choisis d'après ce
   que le modèle possède ; `poseSmoothers`, `others`, `fleetModels` et `vehicleModel`
   supprimés. Armes des engins (fait en 5s) : table `VEHICLE_GUNS` et composants dans
   `src/combat/client/vehicle-guns.ts`. Le train roulant est un système du même
   monde ; `updateOthers` ne fait plus que lancer ces systèmes.
   Essaim (fait en 5t) : `src/creatures/client/swarm-view.ts`, une entité par insecte vivant ;
   `ctx.insects` est son index par numéro du rôle. Âmes du purgatoire (fait en 5u) :
   `src/purgatory/client/soul-view.ts`, les deux boucles d'affichage (dedans, dehors)
   deviennent deux jeux de systèmes sur les mêmes entités ; `soulMeshes` supprimé.
   Serveur (fait en 5w) : chaque salle a son monde ECS (`room.world`) et son pas devient le
   `Schedule` `ROOM_SCHEDULE` ; les engins hébergés y vivent ; les constructions au sol y
   sont des entités, les tourelles automatiques tirent par le système `fireTurrets`
   (`advanceSentries` supprimé). Une salle fermée ne rendait jamais ses emplacements d'entités
   (fuite) : `closeRoomWorld`. En 5x, les autres étapes du pas quittent `Game` pour devenir des
   systèmes de leur domaine (`walkGroundCreatures`, `expireOrdnance`, `hostParked`,
   `vehicleContacts`, `landDeliveries`, `landGroundDrops`, `sampleStats`) ; 56 imports morts
   retirés de `game.js`.
   En 5y, un engin du serveur garde la même entité toute sa vie : être hébergé lui ajoute un
   rig, monter dedans le lui retire (comme `setOwner` côté client), au lieu de détruire et
   recréer l'entité.
   En 5z, côté client : les postes d'équipage sont une table par engin et par siège
   (`src/combat/client/crew-posts.ts` : affût visé, limites de site, viseur, arme lourde,
   missile, obus, DCA) lue par `vehicle-frame`, `input` et `boarding` ; les sons du synthé
   sont une table de recettes (échantillons identiques) ; les tourelles et constructions au
   sol prennent leur comportement de leur modèle (`spinState` d'une Gatling) et leur modèle
   d'une table (`GROUND_MODELS`). Branches `kind ===` / `type ===` : 357 → 289.
   En 6a-6b, côté serveur : la relation `SeatedIn` (et `board`, `leave`), jamais utilisée, est
   supprimée plutôt qu'étendue aux joueurs. Les sièges ont déjà une seule source,
   `vehicle.seats` et `player.vehicle_id`/`seat`, écrits seulement par `assign` et `release`
   (`vehicle-methods.ts`) ; une relation ECS en aurait fait une troisième copie. Un joueur
   deviendra une entité quand un système aura besoin de l'itérer.
   Typage du serveur : l'état d'une salle, d'un joueur (`Pilot`) et d'un engin
   (`RoomVehicle`) est déclaré dans `src/app/server/room-state.ts` (`newRoom`, `vehicleOf`) ;
   `Game` est typé (aujourd'hui dans `game.ts`) ; `requireGame` est une assertion TypeScript. Les
   paramètres des méthodes de domaine et de `COMMANDS` sont typés ; `this` y reste `any` (le
   typer `Game` rend les types circulaires). Ce typage a révélé deux plantages possibles, désormais
   refusés proprement : transférer un poste quand le demandeur est parti, signer au purgatoire
   avant que son âme y soit arrivée.
   En 6c, les armes lourdes en vol du serveur sont des entités de la salle
   (`src/combat/server/ordnance.ts`, lancement typé `Launch`) ; `room.ordnance` supprimé. En 6d, les âmes de la file aussi
   (`src/purgatory/server/souls.ts`) : une étiquette par sorte d'âme (joueur, insecte,
   personnel) au lieu de `kind` et `isStaff` pour les trier ; `leaveQueue` remplace quatre
   boucles identiques ; `room.souls` et `Game.soul` supprimés. En 6e, les colis parachutés
   (`src/economy/server/deliveries.ts`) ; `room.deliveries` supprimé. En 6f, les
   insectes au sol (`src/creatures/server/ground-walk.ts`) : une entité par insecte en marche,
   `room.groundAgents` supprimé ; la règle « insecte arrivé » (`escapedEnemies`), recopiée dans
   le pas et l'instantané, n'existe plus qu'une fois. Marche identique à l'octet près sur une
   vague de 60 s. C'est la base d'une physique des créatures, après le gel : un corps Rapier
   permanent, cinématique quand la créature marche ou grimpe, dynamique quand une explosion ou
   un tir la projette (`Walking`, `Climbing`, `Tumbling`), comme les engins qui changent de
   propriétaire. Suite côté serveur : joueurs, quand un système aura besoin de les parcourir.
   En 6g, le corps des commandes est typé `Received` (`src/app/server/received.ts`) : champs
   `unknown` jusqu'à leur vérification par un garde du module, ce qui a fait trouver les
   lectures faites avant vérification (`room.equipment[body.station]`…) ; la vérification
   de jeton de commande et de point de pose n'existent plus qu'une fois. Test de robustesse
   `received.test.mjs`. En 6h, `game.js` devient `game.ts` : une `interface Game` fusionnée
   avec la classe lui ajoute les méthodes des domaines (`game-type.ts` supprimé) ; `COMMANDS`
   est vérifié contre `CommandHandler`. Le compilateur a trouvé `releaseSoul` appelé sans âme
   (corps resté dans l'arène), `Solid` et `Collider` décrivant la même chose (unifiés) et
   `CrowdEnemy.dummy` mal typé.
   En 6i, côté client, `client.js` devient `client.ts` : les données de `game` sont typées
   par `ClientState` (`src/app/client/client-state.ts`, avec `LocalPlayer`), ses accesseurs
   par déduction, et les modules `*-frame.ts` reçoivent `ctx: ClientGame` au lieu de `any`.
   Le compilateur a trouvé le largage du Castor
   volant cassé depuis la #367 (`airdropSurface` recevait la liste des solides au lieu de la
   requête `SolidQuery`), le bouton « Signer » branché avant la création de `submitPaper`
   (donc inerte), un argument `ball` mort et environ 130 imports et liaisons inutilisés.
   En 6j, l'instantané a un type partagé, `RoomSnapshot` (`src/common/room-snapshot.ts`),
   que le serveur construit et que le client lit ; les types de ses parties sortent de
   `app/server/` vers leur domaine (`Pilot`, `RoomVehicle`, `Soul`, `Parcel`, `Launch`,
   `Preparation`). Le compilateur a trouvé : l'époque de la base lue comme un nombre (c'est
   un texte), l'aperçu de construction qui jouait la commande sur un instantané sans compteurs,
   les postes de fortification sans type de poste, des tirs de canon fixe sans vérifier que le
   poste existe, et une quarantaine de lectures de `game.snap` sans vérifier qu'il existe.
   En 6k, chaque module client d'un domaine déclare son contexte (`BoardingContext`…) : ce
   qu'il lit de `game`, typé, et rien d'autre ; `client.ts` lui passe `game`, que le
   compilateur vérifie contre ce contexte. Plus aucun domaine n'importe `app/client/`
   (`LocalPlayer` va dans `src/player/local-player.ts`, `Untyped` dans `src/common/types.ts`).
   Les interfaces de départ sont tirées des types que le compilateur déduit de `game`.
   En 6l, côté serveur, plus aucun domaine n'importe `app/server/` : le dossier d'une salle et
   la forme de ses systèmes vont dans `src/common/server/room.ts`, les gardes des commandes
   dans `src/engine/net/`, la physique du décor dans `src/office/server/office-physics.ts`,
   les constantes dans le domaine qui les lit. Chaque fichier de systèmes déclare ce qu'il
   demande à `game` (`StructureRules`…). `declaredDamage` doublait `amountOf` : supprimé.
   En 6m, le client n'a plus qu'un monde ECS (décision « un seul monde par côté ») : engins,
   essaim et âmes y sont des entités, chaque vue gardant ses systèmes ; `Model` remplace
   `InsectModel` et `SoulModel`, trois noms d'une même chose.
   Un seul `Schedule` pour ce monde a été écarté : chaque vue tourne à son moment de l'image,
   et son résultat sert aussitôt (caméra du purgatoire sur les âmes, tourelles sur les
   modèles d'engins) ; les regrouper en fin d'image décalerait l'affichage d'une image.
   En 6n, côté serveur, un engin n'a plus qu'un registre : sa fiche est un composant de son
   entité (`Vehicle`, `src/vehicles/server/room-vehicles.ts`), `room.vehicles` et la table
   d'`EcsVehicleHost` sont supprimées (`Hosted` les remplace).
   En 6o, le drapeau `hosted` de la fiche disparaît : `Hosted` est la seule marque d'un engin
   que la physique de la salle simule (`hostVehicle`, `unhostVehicle`).
   La pose de la fiche (`state.p`, `q`, `v`) reste où elle est : c'est le format des
   instantanés et des relais de mouvement, lu par une centaine d'endroits (règles partagées
   comprises) ; `Transform` n'en est que la copie de la physique, pour les engins hébergés.
2. **Montée et descente** par `setOwner` (fait en 5r) : une seule entité par engin dans
   `FleetView`, qui change de propriétaire ; `DrivenVehicle` supprimé. Les autres engins sont
   des corps cinématiques que l'engin piloté heurte (nouveau côté client, comme sur le
   serveur). **À essayer en jeu** : conduite et vol près des autres engins, montée, descente.
3. Reste du combat : `bullet`, `emitBullet`, armes lourdes (`fireHeavy`, `heavyWorld`),
   sur le modèle de `projectile-step.ts`, en passant `localPlayer`.
4. Fait en 5f : `physics()` → `src/vehicles/client/pilot-step.ts` ; `bullet`, `emitBullet`,
   `shoot` → `src/combat/client/gunfire.ts` ; armes lourdes (`fireHeavy`, `heavyWorld`,
   `updateOrdnance`…) → `src/combat/client/heavy-weapons.ts`. Extraits par un codemod sur
   l'AST (voir « Outillage ») ; ces modules portent `// @ts-nocheck` en attendant d'être typés.
5. Fait en 5g : un seul objet d'accès (aujourd'hui `game`) pour tous les modules sortis ; HUD
   (`updateContextHUD`, `updateAimHUD`, `drawRadar`, `updateTankReticle`) →
   `src/app/client/hud-frame.ts` ; créatures (`enemies`, chutes) →
   `src/creatures/client/enemy-frame.ts` ; purgatoire et ciel (18 fonctions) →
   `src/purgatory/client/purgatory-frame.ts`.
6. Fait en 5h-5i : économie → `src/economy/client/economy-frame.ts` ; placement →
   `src/defenses/client/placement-frame.ts` ; boucle des engins (`updateVehicles`,
   `updateOthers`, modèles, équipage) → `src/vehicles/client/vehicle-frame.ts` ; `accept` →
   `src/app/client/accept-snapshot.ts` ; les 95 `let` restants deviennent des propriétés de
   `game` (ex-`clientState`), qui ne garde des accesseurs que pour constantes et fonctions.
   `client.js` : 7 248 → 4 767 lignes.
7. Fait en 5j : son (`src/sound/client/audio-frame.ts`), monde de la base
   (`src/office/client/base-world.ts`), visée des postes (`src/vehicles/client/post-aim.ts`),
   mort et réapparition (`src/player/client/death-sequence.ts`, `life.ts`), reste du combat
   (`src/combat/client/combat-frame.ts`), embarquement et état des engins
   (`src/vehicles/client/boarding.ts`), achats et signature (`src/economy/client/purchase.ts`),
   connexion (`src/app/client/connection.ts`). `client.js` : 3 310 lignes.
8. Fait en 5k : `frame` → `src/app/client/frame.ts` ; clavier, souris et formulaire →
   `src/app/client/input.ts` ; `game` en table d'accesseurs d'une ligne. `client.js` : 2 204
   lignes, dont l'objet `game` (environ 370) et la construction des interfaces.
9. Fait en 5l : `game.js` 2 832 → 1 605 lignes. Les méthodes de `Game` par domaine
   (défenses au sol, engins, combat, économie, purgatoire) vont dans
   `src/<domaine>/server/*-methods.ts`, rattachées au prototype par
   `Object.defineProperties` (`split-class.mjs`). Restent dans `game.js` le cœur de la salle :
   `join`, `command`, `advance`, `sync`, instantanés.
10. Fait en 5n-5o : plus aucun `@ts-nocheck` ; `Game.advance` devient la liste ordonnée
    `ROOM_STEPS` (`src/app/server/room-schedule.ts`, devenue `ROOM_SCHEDULE` en 5w), avec les blocs en ligne nommés
    (équipages des épaves, joueurs absents, vagues, ménage des événements…).
11. Fait en 5p : le répartiteur `Game.command` (chaîne de `if` sur 38 chemins) devient la
    table `COMMANDS` (`src/app/server/commands.ts`) ; `game.js` : 1 351 lignes.
12. Suite : typer les modules en `@ts-nocheck` un par un (en commençant par les plus petits) ;
    transformer les `*-frame.ts` du client et les `*-methods.ts` du serveur en systèmes ECS
    d'un `Schedule`, sur le modèle de `src/vehicles/server/ecs-host.ts`.

## Outillage

Codemods sur l'AST de `scripts/codemod/` (parseur `rolldown/experimental`, positions en unités
JS, résolution des portées : une variable locale homonyme n'est jamais réécrite) :

- `extract.mjs <de> <vers.ts> <fabrique> fn…` : déplace des fonctions de haut niveau dans un
  module `create…(ctx)` ; leurs références à l'état du fichier deviennent `ctx.nom`
  (`game.x` devient `ctx.x`) ; les imports utiles sont recopiés ; l'objet `game` reçoit les
  accesseurs qui lui manquent. Le dossier de destination doit exister.
- `to-object.mjs <fichier> <objet> nom…` : des `let` de haut niveau deviennent des propriétés
  d'un objet (créé ou complété) ; une valeur initiale non littérale reste une affectation à sa
  place.
- `free.mjs <module>` : identifiants libres d'un module ; après une extraction, il ne doit
  rester que des globales (`Math`, `performance`…).
- `split-class.mjs <fichier> <Classe> <vers.ts> <export> méthode…` : déplace des méthodes
  d'une classe vers un module de domaine, rattachées au prototype ; les liaisons du fichier
  qu'elles utilisent sont exportées et importées en retour (import circulaire, lu à l'exécution).
- `name-listeners.mjs <fichier>` : nomme les callbacks des `addEventListener` de haut niveau
  (relais `(event) => onX(event)`), pour qu'`extract.mjs` puisse les déplacer.
- `annotate-any.mjs <fichier.ts>…` : `: any` sur les paramètres non typés et retrait de
  `@ts-nocheck`.
- `fix-index.mjs` (lit la sortie de `tsc`) : `table[k]` indexé par `any` devient
  `table[k as keyof typeof table]`.
- `rename-params.mjs [--when r] r=room … -- fichiers` : renomme des paramètres en respectant
  les portées ; saute une fonction où le nouveau nom est déjà pris.
- `name-from-collection.mjs fichiers` : nomme une variable de boucle ou de rappel d'après sa
  collection, un index d'après ce qu'il parcourt, `catch` → `error`, écouteur → `event`.
- `rename-identifier.mjs ancien nouveau fichiers` : renomme partout un identifiant qui a un seul
  sens dans le code (liaisons, références, propriétés), sans toucher aux chaînes ni aux commentaires.
- `lets.mjs`, `shadow.mjs`, `deps.mjs` : inventaire des `let`, des ombres et des dépendances
  d'une fonction.

Après chaque passe : `npx prettier --write`, `npm run check`, `npm run e2e`.
