# Refactoring — une base propre pour la performance

Le concept du jeu est validé par des parties régulières. Ce qui le gâche, ce sont les
performances (le jeu saccade au bout d'un moment) et un code où chaque retour de joueur est
risqué à implémenter. Le chantier pose la base définitive : un seul modèle ECS
([ECS](../ecs.md)), rangé en mécaniques et éléments ([architecture](../code-structure.md)), sur lequel les IA
travaillent de façon cadrée.

## Règles du chantier

- **Fonctionnalités gelées.** L'utilisateur décide de la fin du gel.
- Casser temporairement est permis ; garder deux façons de faire ne l'est pas : chaque PR
  supprime le code qu'elle remplace.
- **Pas de mesure ni d'optimisation de performance pendant le chantier** : la structure bouge
  encore. On mesure une fois la base en place, avant toute optimisation, jamais à l'aveugle.
- Un nouveau comportement (insectes en boids, physique des volants…) est une fonctionnalité :
  après le gel, sur la nouvelle base.
- Un petit bug évident croisé en chemin peut se corriger dans la PR en cours, sans attendre la
  fin du gel ; un bug qui demande une décision de jeu attend.
- **Ranger passe avant les détails de jeu.** Un texte, un réglage ou un petit comportement
  propre à un élément peut s'aligner sur celui de la mécanique qu'il partage (le Castor volant
  affiche « construire » comme le Castor) : ces différences visibles montrent à l'utilisateur
  ce qui partage une mécanique. La PR le dit ; une entrée `changelog.d/` le signale au joueur.
- **De gros morceaux, même s'ils changent le jeu.** Une PR peut réordonner ou réécrire une
  grande partie à la fois, au prix de petits changements visibles (ordre des actions d'une
  image, décalage d'une image) : l'ancien code n'avait pas été pensé, et l'utilisateur vérifie
  en jouant après la PR. La PR dit quoi regarder.

## Acquis

- Client regroupé par Vite ; code rangé en mécaniques, éléments, monde et catalogue ; tout passe `tsc` sans `@ts-nocheck`.
- `client.ts` et `game.ts` découpés en modules de mécanique (`*.frame.ts` et fabriques
  `create…(ctx)` côté client, `*.commands.ts` et systèmes côté serveur) ; plus aucune mécanique
  n'importe `app/`, et le serveur n'importe aucun dossier `client/`. `game.ts` ne garde que
  la vie d'une salle (entrée, départ, pas, remise à zéro, instantané, commandes) ; `client.ts`
  n'est plus que l'assemblage : l'état du client, la scène (`stage.ts`), puis chaque module,
  dont le renvoi rejoint `game` ([le client assemblé](../code-structure.md#le-client-assemblé)).
- Les modèles 3D sont fabriqués dans leur élément et réunis par le catalogue (`vehicle-models.ts`, `insect-models.ts`,
  `humanoid.view.ts`) ; `engine/` ne garde que des formes de base (`primitives.ts`). Plus aucun code
  partagé n'importe un dossier `client/`.
- Corps des commandes typé `Received`, instantané typé `RoomSnapshot` ; commandes
  du serveur typées par ce qu'elles lisent de `Game` (`…Rules`), effets de la salle, demandes
  d'échange de poste et bons d'achat typés. Côté client, le combat est typé (balles en vol,
  obus lourds, impacts) et l'envoi des commandes a un seul type (`RoomAction`, `RoomApi`).
- Chaque salle a son monde ECS et son pas `ROOM_SCHEDULE` ; y sont des entités : joueurs (leurs
  nombres en colonnes, les places écrites sur eux seuls), engins (une seule fiche par engin, `Hosted` quand la
  salle le simule), défenses au sol, armes lourdes en
  vol, corps qui marchent (pont du bureau et purgatoire, âmes comprises), colis, insectes au sol.
- Chaque salle avance par pas fixes de 1/30 s, menés par la boucle des salles du serveur ;
  une commande rattrape les pas dus avant d'agir ([serveur](../udp-server.md#état-en-mémoire)).
- Les tableaux des composants grandissent à la demande (jusqu'à 2²⁰ entités par processus) ;
  chaque monde a son budget.
- Les insectes au sol du serveur marchent sur des colonnes de nombres (`WalkPose`, `Walk`) ;
  l'essaim du client aussi (`Swarming`, `SwarmPose`, `SwarmStep`).
- Le serveur pousse l'état de la salle à chaque connexion ; le client ne le demande plus et
  les réponses aux commandes ne portent plus d'instantané.
- Un seul transport entre client et serveur : WebRTC sur UDP, secours TCP par WebSocket ; le
  maillage WebRTC entre navigateurs et le chemin HTTP des commandes sont supprimés.
- Les défenses au sol du serveur n'existent que dans le monde de la salle (`Structure`,
  `Durability`, `Magazine`, `AutoTurret`, `Falling`) ; la règle de construction juge sans
  rien changer, le serveur applique. Colis et postes d'équipement aussi (`Dropped`,
  `ParcelFall`, `Station`) ; un canon anti-matériel est une seule entité, construction et poste.
  Un lancement d'arme lourde ne change jamais : un rebond en pose un nouveau. Les corps qui
  marchent n'existent que dans le monde, côté serveur comme côté client (`Walking`,
  `WalkerCard`, lus et écrits par leur `WalkBody`) ; une âme du purgatoire est son corps.
- Ce qui change sur un engin, côté serveur, ne vit que dans ses colonnes (pose, vitesses, PV,
  départ du pont, carburant, munitions, épave), lues et écrites par sa fiche (`RoomVehicle`) ;
  l'armement lourd et les contacts sont de petites fiches remplacées à chaque changement.
- Plus aucun nom d'une lettre dans le code, tests et scripts compris, hors champs du
  protocole JSON et composante `w` des quaternions.
- Le JSON reçu d'un pair ou du serveur (mouvement, patch d'instantané) se lit en `unknown`
  et se vérifie champ par champ. Restent en `any` les enregistrements que l'étape 2 refait
  (`PilotState`, mouvement relayé) et les nœuds TSL du rendu.
- Le client a un seul monde ECS : engins (l'engin piloté change de propriétaire par
  `setOwner`), essaim et corps qui marchent, avec un composant `Model`.

## Étapes restantes, dans l'ordre

1. **Données ECS en colonnes de nombres.** Ce qu'un système parcourt (position, vitesse, PV,
   minuteries, états codés en nombres) devient un champ de `defineComponent` ; `Refs` reste
   pour ce qui n'est pas une donnée (modèle Three, corps Rapier) et pour ce qui ne change pas.
   Les fiches rangées dans un `Refs` (`Vehicle`, `Snapshot`) se décomposent à
   mesure que des systèmes les parcourent.
2. **Le serveur envoie l'état.** Il pousse l'instantané JSON de la salle à chaque connexion,
   et derrière la réponse d'une commande ([état poussé](../udp-server.md#état-poussé)).
   Reste, partie par partie, le monde ECS comme seule copie de l'état de la salle (fait :
   défenses au sol, colis, postes d'équipement, armes lourdes, corps qui marchent, engins,
   joueurs). Ensuite :
   - le mouvement d'un joueur en colonnes : son état rapporté (`state`) ne recopie plus la
     pose de l'engin qu'il pilote, qui n'est que celle de l'engin ;
   - ce qui bouge passe par le relais commun des mouvements (`src/engine/net/motion-relay.ts`,
     un lot par salle, deltas contre une image clé), rendu générique pour d'autres entités
     que les joueurs ; les événements rares (construction, tir, livraison) en JSON fiable.
     Décision de l'utilisateur : pas de paquet par destinataire ni d'accusés (raisons et
     mesures : [ECS](../ecs.md), point 9) ; le prototype de deltas acquittés est supprimé.
     Ces deux points changent ce que les joueurs voient bouger : ils se vérifient en jouant, avec
     l'utilisateur. L'étape 3 avance en attendant.
3. **Mécaniques et éléments.** Le jeu se range en mécaniques partagées et en éléments minces
   qui les assemblent ([cible](#cible--mécaniques-et-éléments)). Dans l'ordre :
   - fait : règles dans [architecture](../code-structure.md#mécaniques-et-éléments),
     vérifiées par `npm run check:structure` ; un dossier par engin avec sa recette (profil,
     échelle, place de stationnement, largeur de coque), que `VEHICLES` assemble, son modèle 3D
     et ses données Meshy (`move-files.mjs` déplace les fichiers en suivant leurs imports) ; une
     recette par défense (DCA fixes, canon antichar, tourelles automatiques), que `FIXED_DCA`,
     `FORTIFICATIONS` et `TURRET_SPECS` assemblent, avec son modèle 3D et ses données (les
     trois DCA fixes partagent leur assemblage, `flak.view.ts`) ; une recette par espèce
     d'insecte (statistiques, traits de marcheur), que `SPECIES_RECIPES` assemble, avec sa vue
     et ses données Meshy ; les magasins, les postes d'équipage (`crewPosts`) et la caméra de
     poursuite (`chaseCamera`) de chaque engin dans sa recette ; tout le code des anciens
     domaines rangé en mécaniques, éléments (catégories `characters` et `equipment` en plus),
     lieux (`src/world/`) et tables d'éléments (`src/catalog/`), avec les rôles `.physics.ts`,
     `.entities.ts`, `.frame.ts`, `.sound.ts`, `.worker.ts` ;
   - une mécanique par PR, en commençant par celles des exemples (`wheels`, `seating`,
     `turret`, armes, `builder`, `buildable`, `supply-point`) ; chacune apporte sa part du HUD,
     qui remplace les tables par type (fait : aide des commandes et panneaux des engins et des
     postes fixes) ;
   - les recettes des éléments remplacent les tables de contenu (fait : la boutique, `SHOP`,
     réunit l'offre `shop` des recettes ; les constructions au sol, `GROUND_BUILDS`, leur
     offre `build` ; reste `VEHICLES`) ;
   - les dossiers qui choisissent encore par type se découpent en mécaniques, puis
     disparaissent (fait : le dossier des défenses, réparti entre `buildable`, `builder`,
     `ground-walk`, `manned-gun` et `auto-turret`, celui des créatures, dans `swarm`, et celui des engins, entre `vehicle`, `wheels` et
     `manned-gun`) ; une mécanique cesse
     d'importer `catalog/` (fait : aucun élément ne l'importe, les formes des recettes sont
     des types de mécaniques) et les modules `.frame.ts` deviennent des systèmes (fait : chaque
     image du client est un `Schedule` à phases, `src/app/client/client-schedule.ts` ; reste
     à faire de leurs fonctions des systèmes de leur mécanique, ajoutés à ce `Schedule`).
4. **Reste de l'ancien code** : branches
   `kind ===` restantes, vers des tables ou des composants (fait : constructions au sol,
   `GROUND_BUILDS` ; postes et canons manœuvrés : portée, intervalle, fusées, rafales par
   `RapidFire` ; armes, munitions et postes d'équipage des engins, magasins des
   recettes et `crewPostOf` ; service payant, par composants et tables ; comportement en
   foule des insectes, par la partie `crowd` de leur recette ; murs, appâts et rubans, par
   les traits de leur recette ; armes lourdes : fusée de proximité et charge directe ; engins :
   armes montées, postes d'embarquement, livrée, matériau et cellule des hélicoptères, champs
   `guns`, `posts`, `livery`, `material` et `helicopter` de leur recette ; matériau, taille et symbole des insectes, avions, vol approuvé, sirène de piqué, visée de départ
   des postes, formulaires d'embarquement (`paperwork`), compte des munitions du HUD, lu dans
   les magasins ; engins de départ, `starter`). Nomment encore un élément : le directeur des
   vagues pour sa composition (`wave-preparation.rules.ts`, `waves.rules.ts`), la liste des
   insectes de débogage, et les points mesurés d'un modèle (`VEHICLE_ANCHORS.tank`,
   `.flaktruck`, `.helicopter`) dans la visée du char, la DCA mobile et les armes de
   l'hélicoptère. Les plus nombreuses restantes,
   `kind === 'enemy'`/`'player'` des corps qui marchent, touchent la file du purgatoire : elles
   se font avec des tags et se vérifient en jouant. Restent ouverts les enregistrements que l'étape 2 refait : `PilotState`,
   `VehicleMotionState` et le mouvement relayé (`remoteMotion`, encore `Untyped` :
   `MotionState` ne décrit pas tout ce que les joueurs relaient).

Ensuite : mesurer sur une longue partie (durée d'image, pas du serveur, mémoire, entités,
appels de dessin, taille des messages), puis optimiser.

## Cible : mécaniques et éléments

Une **mécanique** (`src/mechanics/<mécanique>/`) porte un comportement entier : ses
composants, ses systèmes, ses règles, ses commandes, et côté client ses touches, son rendu
et sa part du HUD. Un **élément** (`src/elements/<catégorie>/<élément>/`) est un objet du jeu :
sa recette (quels composants, avec quels réglages), son modèle 3D, ses données générées, et
seulement ce qui n'existe que chez lui. Les catégories (`vehicles`, `defenses`, `creatures`,
`characters`, `equipment`) servent à s'y retrouver : elles ne portent aucun code, et un élément hybride va là
où un joueur le chercherait. Une mécanique ne connaît aucun élément ; un élément ne s'appuie
que sur des mécaniques, jamais sur un autre élément.

Le nom d'un fichier dit de quoi il parle, son suffixe quel rôle il joue ([table des
rôles](../code-structure.md#mécaniques-et-éléments)).

Exemple, le Castor et le canon antichar (fichier actuel entre parenthèses) :

```
src/mechanics/
  wheels/          Castor et D2 (castor.physics.ts, wheel-kinematics.rules.ts, flak-truck.physics.ts)
    wheels.components.ts  wheels.rules.ts  wheel-drive.system.ts
    client/  wheels.input.ts  wheels.hud.ts  wheels.view.ts (running-gear.view.ts)
  seating/         Castor et canon antichar : un poste manœuvré est un siège
    seating.components.ts  seating.commands.ts  seat-exchange.system.ts
    client/  seating.input.ts  seating.hud.ts (boarding.frame.ts)
  turret/          canon antichar, char, D2, DCA (manned-gun.rules.ts, post-aim.frame.ts)
  machine-gun/     Castor, chasseurs, char (magazine.components.ts, gunfire.frame.ts)
  heavy-gun/       canon antichar, char, D2, H2, bombes (HEAVY, ordnance.ts, heavy-sim.system.ts)
  magazine/        réserves et recharge (armament.rules.ts, ground-ammo.rules.ts, reload.hud.ts)
  builder/         Castor : construire (build-tool.ui.ts, placement-*.ts)
  buildable/       barricade, ruban, sucre, tourelles, canon antichar : offre de construction, pose, chute (buildable.rules.ts, ground-defense.rules.ts, structures.entities.ts)
  supply-point/    Castor et postes : ravitaille et répare (service-zones.view.ts, paid-service.rules.ts)
  durability/  fuel/  chase-camera/
src/elements/
  vehicles/castor/
    castor.recipe.ts
    client/  castor.view.ts  castor.data.ts  top-view.view.ts
  defenses/antitank/
    antitank.recipe.ts  howitzer.rules.ts
    client/  antitank.view.ts  antitank.data.ts
```

Esquisse de recettes (les valeurs viendront du code actuel) :

```ts
export const CASTOR = element('castor', {
  durability: { hp: 400 },
  fuel: { seconds: 300 },
  wheels: { layout: '6x6', steering: 'ackermann' },
  seating: [{ seat: 'pilot', door: 'left', machineGun: { intervalSeconds: 0.16, rounds: 500 } }],
  builder: {},
  supplyPoint: { refuel: true, ammo: true },
});
export const ANTITANK = element('antitank', {
  buildable: { cost: 40 },
  durability: { hp: 600 },
  seating: [{ seat: 'gunner', turret: { pitchDegrees: 30 }, heavyGun: { projectile: 'antitank' } }],
  magazine: { antitank: 20 },
});
```

L'aide, le panneau et les munitions près du réticule se déduisent des composants : roues
(« Z/S : avancer/reculer »), mitrailleuse au siège (« Clic : mitrailleuse »), constructeur
(« G : construire »), siège (« F : sortir »). Le Castor et le canon antichar sont reliés sans
se connaître (`builder`, `buildable`) ; le D2 prend `wheels` sans passer par le Castor.

Points ouverts, tranchés en migrant : une vue verticale du Castor volant commune avec la vue
de dessus du Castor (sinon elle reste dans `castor/`) ; `machine-gun`, `heavy-gun` et
`magazine` séparés ou réunis ; une liste unique des éléments, le
navigateur retrouvant les vues par nom.

## Dette connue

- Les champs du protocole JSON gardent des noms courts (`p`, `q`, `v`…) : l'envoi binaire de
  l'étape 2 les remplace.

## Outillage

Codemods de `scripts/codemod/` : scripts qui réécrivent le code sur son arbre syntaxique
(parseur `rolldown/experimental`), en respectant les portées. Après chaque passe :
`npx prettier --write`, `npm run check`, `npm run e2e`.

- `extract.mjs` déplace des fonctions vers un module `create…(ctx)` ; `free.mjs` liste les
  identifiants libres d'un module ; `deps.mjs`, `lets.mjs`, `shadow.mjs` inventorient
  dépendances, `let` et ombres.
- `to-object.mjs` change des `let` en propriétés d'un objet ; `split-class.mjs` déplace des
  méthodes d'une classe vers un module de mécanique ; `name-listeners.mjs` nomme les écouteurs.
- `annotate-any.mjs`, `fix-index.mjs` : typage de départ.
- `rename-params.mjs`, `name-from-collection.mjs`, `rename-identifier.mjs` : renommages.
- `move-files.mjs` déplace des fichiers (`git mv`) et corrige les imports relatifs, les chemins
  cités et les noms de fichier seuls dans le code, les scripts et la doc.
