# Entités, composants, systèmes (ECS)

Tout le jeu passe dans un seul modèle de données, l'ECS, une mécanique à la fois
([chantier](tasks/refactoring.md)). Cette page explique le modèle, puis les décisions prises,
puis ce que portent aujourd'hui les mondes du serveur et du client. Pour un premier
contact, lire d'abord le [guide du développeur](developer-guide.md).

## Le modèle en un écran

- Une **entité** est un numéro : un engin, une construction, un colis, un insecte.
- Un **composant** est une donnée qu'une entité a ou n'a pas. Ses champs numériques sont
  rangés en colonnes (un tableau typé par champ, indexé par l'entité) ; un objet qui n'est pas
  un nombre (modèle 3D, corps Rapier, ce qu'est l'entité) va dans un `Refs`.
- Un **système** est une fonction appelée à chaque pas, qui parcourt les entités ayant
  certains composants et les fait évoluer.
- Un **monde** contient les entités : un par salle sur le serveur, un seul dans le client.
  Son pas est un `Schedule` qui range les systèmes par phase : `input`, `simulate`,
  `physics`, `sync`, `rules`, `replicate`, `render`.

Exemple réel, les colis parachutés (`src/mechanics/delivery/server/deliveries.entities.ts`) :

```ts
/** What a parcel is: what does not change as it falls. */
export const Dropped = new Refs<ParcelDrop>();
/** Its fall: its height and where it will land, at the server clock `at` (ms). */
export const ParcelFall = defineComponent('ParcelFall', {
  y: Float64Array,
  landingY: Float64Array,
  at: Float64Array,
});

export function dropParcel(world: GameWorld, parcel: Parcel): void {
  const { y, landingY, at, ...drop } = parcel;
  const entity = spawn(world);
  Dropped.set(entity, drop);
  tag(world, entity, Dropped);
  attach(world, entity, ParcelFall, { y, landingY: landingY ?? 0.00005, at });
}
```

Le système `landDeliveries`, dans la phase `rules` du pas d'une salle, parcourt les entités
qui ont `Dropped` et `ParcelFall` (`slots(world, [Dropped, ParcelFall])`), les fait
descendre et, à l'atterrissage, retire l'entité et crée l'engin ou le poste acheté. Le jeu
n'appelle bitECS qu'à travers `src/engine/ecs/ecs.ts` (`spawn`, `attach`, `tag`, `slots`,
`despawn`, `Schedule`…) ; les composants transverses (`Transform`, `Motion`, `Authority`)
sont dans `src/engine/ecs/components.ts`.

## Pourquoi

Faire varier un comportement par branches (`kind === 'gatling'`) dans de gros fichiers rend le
code ingérable : chaque cas en touche d'autres. Une
entité est ici **ce que ses composants disent qu'elle est** : un nouveau type s'ajoute par
déclaration, sans toucher au code générique. La performance passe en premier, la lisibilité
juste derrière ; l'ECS ne règle pas à lui seul les goulots du rendu ni du réseau, mais il donne
un modèle de données sur lequel les traiter.

## Décisions

1. **Tableaux typés indexés par emplacement, un index d'entités par processus.** Chaque champ
   numérique d'un composant est un tableau typé (`Float64Array`, `Uint32Array`…), un par
   processus, qui double quand un emplacement au-delà est pris (jusqu'à `MAX_SLOTS`, 2²⁰). Tous
   les mondes du processus (les salles du serveur, les mondes d'un test) partagent un seul index
   d'entités : deux entités n'ont jamais le même emplacement, chaque monde ne voit dans ses
   requêtes que les siennes, et chacun a son budget d'entités (`createGameWorld(capacity)`). Pas
   d'allocation par entité ni par image ; une boucle relit `Field.array` par le champ, sans le
   garder d'une apparition à l'autre (il est remplacé quand les tableaux grandissent).
2. **Le composant est son propre stockage, lu par `get`/`set`.** `Health.hp.get(entity)` et
   `Health.hp.set(entity, 40)` masquent l'emplacement ; les boucles chaudes lisent
   `Health.hp.array[slotOf(entity)]`. Ce qu'un système parcourt (position, vitesse, PV, minuteries,
   états codés en nombres) est un champ de composant. `Refs<T>` garde ce qui n'est pas un
   nombre (rig Rapier, maillage, ensembles de noms), ou ce qu'est une entité quand cela ne
   change pas (la forme d'une construction, envoyée telle quelle) : jamais ce qui change. Un
   tel objet n'est pas modifié en place ; un événement rare (l'amélioration d'une tourelle) en
   pose un nouveau.
3. **Variation par composition.** Pas de `kind === '…'` dans un système : une tourelle Gatling
   est une entité avec une cadence rapide, pas un cas particulier du système de tir. La recette
   d'un élément est l'assemblage de ses composants, avec leurs réglages : à son apparition,
   l'objet reçoit ceux de sa recette, et c'est le seul moment où on la lit. Ensuite, un système
   dit par sa requête ce qu'il traite (`slots(world, [Wheels, Rig, …])`) et ne voit que ces
   objets : il ne demande pas à un objet ce qu'il est, ne relit pas sa recette par son type
   (`VEHICLES[type]`), et ne teste pas un composant objet par objet. `has` reste pour un geste
   ponctuel hors des systèmes (le bouton qui doit savoir si l'engin occupé roule) ; s'il se
   répète, il manque un système. Exemple : les roues
   (`src/mechanics/wheels/wheel-drive.system.ts`, `wheel-rest.system.ts`).
4. **Un système est une fonction** `(monde, dt, contexte)`, rangée dans une phase de
   `Schedule` : `input`, `simulate`, `physics`, `sync`, `rules`, `replicate`, `render`. Un
   système qui a un état à lui le garde dans une fermeture. C'est la forme de Bevy et de
   Flecs ; il n'y a pas d'héritage de comportement.
5. **Rapier reste maître des corps dynamiques, dans un seul monde par côté.** Un monde Rapier
   par monde ECS (`usePhysics`, avec le décor) ; le rig est une `Refs`. Les rigs appliquent
   leurs forces (`simulate`), le monde avance une fois (`physics`, mode différé de
   `PhysicsWorld`), puis `sync` recopie en un passage la pose des corps simulés vers
   `Transform` et `Motion`, seul sens de copie. Les entités sans corps écrivent `Transform` directement.
6. **Autorité par composant.** `Authority.owner` vaut `SERVER` (0) ou l'identifiant réseau du
   joueur. Seul le propriétaire simule l'entité et réplique sa pose ; les autres la reçoivent.
   La propriété ne change qu'à la montée à bord et à la descente d'un engin.
7. **Transfert d'autorité explicite et complet** (`setOwner`) : le nouveau propriétaire part
   de la pose et de la vitesse répliquées ; rendu au serveur, l'engin a le moteur coupé et les
   freins serrés, et garde sa vitesse (règle du jeu : on peut quitter un engin en mouvement).
   Seul le résidu du solveur au repos est remis à zéro, par la règle de repos (`restWheels`).
8. **Client et serveur partagent le modèle.** Composants et systèmes de règle partagée vivent
   dans `src/` ; le rendu et les entrées restent côté client, la salle et l'argent côté
   serveur. Aucun anti-triche ([confiance](trust-model.md)) : le serveur applique la pose que
   lui envoie le propriétaire d'un engin.
9. **Un seul relais des mouvements, commun à la salle** (`src/engine/net/motion-relay.ts`,
   [mouvements](udp-server.md#mouvements)) : le serveur encode une fois par salle un lot que
   tous ses joueurs reçoivent. Chaque état part entier comme image clé au plus une fois par
   seconde, sinon comme les champs qui diffèrent de cette image clé, avec leur valeur entière
   (pas un écart) : un paquet perdu ne coûte rien, le suivant suffit, sans accusé de
   réception. Mesuré : un pilote passe d'environ 150 à 80 octets par envoi, un joueur à pied
   de 210 à 60. Des deltas contre l'état acquitté par chaque destinataire ont été écartés : un
   encodage par joueur et des accusés pour des paquets à peine plus petits, puisqu'un corps en
   mouvement change de pose et de vitesses à chaque envoi ; leur seul vrai gain, n'envoyer à
   chacun que ce qui le concerne, ne sert pas dans une salle où tout le monde voit tout le
   monde. Ce qui bouge passera par ce relais, rendu générique, plutôt que par un second
   mécanisme. La sérialisation de bitECS n'est pas utilisée : son mode différentiel compare
   avec l'envoi précédent et coûte 13 octets pour un seul flottant modifié (mesuré).

## Ajouter un type d'entité

1. **Où** : composants et systèmes dans leur mécanique (`src/mechanics/<mécanique>/`), la
   recette de l'objet dans son élément (`src/elements/<catégorie>/<élément>/`), le rendu dans
   leur `client/` ; suffixes de rôle dans
   [architecture](code-structure.md#mécaniques-et-éléments).
2. **Composants** : réutiliser `Transform`, `Motion` et `Authority` de
   `src/engine/ecs/components.ts` ; déclarer les composants propres à la mécanique avec
   `defineComponent` (données numériques seules) ou `Refs` (objet hors tableaux : rig, maillage).
3. **Créer** : `spawn`, puis `attach` (ou `tag` pour un `Refs`) pour chaque composant que
   la recette donne, avec ses réglages. La partie de la recette qui le décrit est un type de la
   mécanique (`WheelsSpec` dans `wheels.components.ts`).
4. **Systèmes** : une fonction `(monde, dt, contexte)` rangée dans une phase de `Schedule`.
   Réutiliser ceux qui existent ; un nouveau système ne porte qu'un comportement nouveau. Un
   type ne se distingue jamais par `if (type === …)` dans un système : par ses composants et
   leurs réglages, posés par sa recette.
5. **Réseau** : l'entité ne bouge que chez son propriétaire (`Authority.owner`), qui envoie
   sa pose par le relais des mouvements.
6. **Test** : `<sujet>.test.mjs` à côté du module, qui crée l'entité, fait tourner les systèmes
   et vérifie ce qu'on ne voit pas en jouant (réplication, autorité, repos).

Exemples : les colis (`src/mechanics/delivery/server/deliveries.entities.ts` et son test), et
pour un corps physique les roues (`src/mechanics/wheels/`), assemblées par `rigVehicle`
(`src/mechanics/vehicle/vehicle-physics.system.ts`) et testées par `vehicle-physics.system.test.mjs`.

## Bibliothèque : bitECS, et Flecs comme référence

- **bitECS 0.4.0**, paquet npm à version fixe :
  entités, composants, requêtes (`And`, `Or`, `Not`), relations (exclusives, à suppression
  automatique, hiérarchies), modèles (`addPrefab`, `IsA`), observateurs (`onAdd`, `onRemove`,
  `onSet`, `onGet`). Le jeu ne l'appelle qu'à travers `src/engine/ecs/ecs.ts`, qui fixe nos choix.
- **Flecs** sert de référence de concepts pour ce que bitECS ne couvre pas : ordre des systèmes
  (bitECS : « No formal concept of systems, only queries »), détection de changements, outils
  d'inspection. Chaque emprunt se vérifie dans sa documentation au moment du besoin.
- **Écarts vérifiés dans le code de bitECS 0.4.0**, couverts par `src/engine/ecs/ecs.test.mjs` :
  - son versionnage (`withVersioning`) **perd des entités vivantes** dès que des identifiants
    sont recyclés : sa table `sparse` est écrite avec l'identifiant versionné et lue avec
    l'identifiant nu (code de 0.4.0 et de sa branche `main`). Sur le serveur, l'ajout suivant
    levait « Cannot add component » dans `Game.advance`. `src/engine/ecs/ecs.ts` n'utilise donc pas ce
    versionnage : bitECS ne voit que des emplacements nus, et la génération (12 bits) est tenue
    par notre couche ;
  - `withVersioning()` sans argument donne d'ailleurs 8 bits de génération, pas les 12 que sa
    documentation annonce ;
  - un identifiant avec sa génération n'indexe pas un tableau typé (l'écriture `hp[e]` est
    perdue sans erreur) : on indexe par l'emplacement, `e & SLOT_MASK` ; les requêtes rendent
    des emplacements (`slots`, sans allocation) ou des identifiants (`entities`) ;
  - un emplacement réutilisé garde les valeurs de son ancien occupant : `attach` les efface ;
  - retirer un composant ne déplace aucune donnée, seule l'appartenance aux requêtes change.

## Identifiants

- **Local : 20 bits d'emplacement et 12 bits de génération** dans un entier de 32 bits
  (`slotOf`, `generationOf`), la répartition par défaut d'EnTT en 32 bits. Une génération
  augmente à chaque réutilisation de l'emplacement ; `alive(world, entity)` détecte un identifiant périmé.
- **Réseau : l'identifiant du serveur**, de même format. `NetIds` (`src/engine/ecs/ecs.ts`)
  relie un identifiant du serveur à l'entité locale et garde en attente une référence reçue
  avant son entité ; seuls les tests s'en servent aujourd'hui, le jeu désignant ses engins
  et ses joueurs par leur identifiant de partie.
- **Réutilisation différée (à décider avec des mesures).** bitECS réutilise un emplacement
  aussitôt. Quake refuse de réutiliser un emplacement libéré depuis moins de 0,5 s
  (`ED_Alloc`, `sv.time - e->freetime > 0.5`, sauf pendant les 2 premières secondes) pour qu'un
  client ne croie pas qu'une entité s'est transformée en une autre ; Mirror (file avec délai)
  et une demande sur le forum Photon vont dans le même sens. Avec une génération, la
  quarantaine ne protège que du recoupement après 4096 réutilisations d'un emplacement.

Sources : [EnTT `entity.hpp`](https://raw.githubusercontent.com/skypjack/entt/master/src/entt/entity/entity.hpp),
[Quake `pr_edict.c`](https://raw.githubusercontent.com/id-Software/Quake/master/WinQuake/pr_edict.c),
[Unity Netcode, `ghostId`](https://docs.unity3d.com/Packages/com.unity.netcode@1.1/api/Unity.NetCode.GhostInstance.ghostId.html),
[bitECS](https://github.com/NateTheGreatt/bitECS),
[Flecs, FAQ](https://raw.githubusercontent.com/SanderMertens/flecs/master/docs/FAQ.md).

## Ce que portent les mondes aujourd'hui

Inventaire détaillé, à consulter au besoin. Existent :

- le noyau `src/engine/ecs/ecs.ts` (sur bitECS) ;
- les composants transverses `src/engine/ecs/components.ts` : `Transform`, `Motion`,
  `Authority` (et `SERVER`) ;
- les engins sur Rapier, `src/mechanics/vehicle/vehicle-physics.system.ts` ; le serveur y simule tous les engins
  sans pilote (`src/mechanics/vehicle/server/parked-vehicles.system.ts`) ;
- le monde de chaque salle sur le serveur (`room.world`, `src/common/server/room.ts`) : son pas,
  fixe (1/30 s, `Game.advance` et l'horloge `FixedStep` de la salle),
  est le `Schedule` `ROOM_SCHEDULE` (`src/app/server/room-schedule.ts`), dont les systèmes
  reçoivent `{ game, room, now }`. Un système de mécanique est un `RoomSystem<…Rules>` : il
  déclare ce qu'il demande à `game` (`StructureRules`…), et le compilateur vérifie que `Game`
  le fournit quand `ROOM_SCHEDULE` l'ajoute.
  Une salle fermée ou relancée rend ses emplacements (`closeRoomWorld`, `clear`). Il porte :
  - les joueurs de la salle (`src/mechanics/player/server/room-players.entities.ts` : `Player` vers leur fiche, un
    `RoomPlayer`). Leurs nombres vivent dans leurs colonnes, la seule copie : vie
    (`PlayerLife` : vivant ou mort, PV, numéro de vie), poste (`PlayerPost` : à pied, pilote,
    équipage ou défense, numéro de poste, formulaires signés), présence (`PlayerPresence`),
    place dans la salle (`PlayerBerth` : baie, couleur, lit). Où un joueur est assis n'est
    écrit que sur lui (`Seating`, remplacé à chaque changement) : l'équipage d'un engin se lit
    sur ses joueurs (`crewOf`, `occupantOf`). La fiche lit et écrit tout cela comme des
    propriétés ; son état rapporté par le client (`state`) reste un enregistrement ouvert. Les
    instantanés en envoient une vue (`playerView`). Leur identifiant mène à leur fiche
    (`playerById`), `roomPlayers` les rend dans leur ordre d'arrivée. Une salle relancée
    emmène ses joueurs dans son nouveau monde, les mêmes fiches (`carryPlayers`) ;
  - les engins de la salle (`src/mechanics/vehicle/server/room-vehicles.entities.ts` : `VehicleId`, et `Vehicle`
    vers leur fiche, un `RoomVehicle` ; `Hosted` quand la physique de la salle les simule). Ce
    qui change vit dans leurs colonnes, la seule copie : pose et vitesses (`Transform`,
    `Motion`), points de vie (`Durability`), départ du pont (`Departure` : prêt, déjà piloté,
    en train de se poser jusqu'à, en l'air depuis), réserves (`Supply` pour le carburant, `Ammo` avec une
    colonne par sorte de munition), épave (`Wreckage`), PV rapportés par le pilote
    (`PilotReport`). Ses sièges viennent de sa recette à son arrivée (`Seating`, sa partie
    `seating`), que lisent les commandes qui l'embarquent. Ce qui change rarement est une petite fiche remplacée à chaque changement :
    l'armement lourd (`Armaments`, par `arm`) et les insectes touchés au dernier pas
    (`ContactLatches`). La fiche, le même objet toute la vie de l'engin, lit et écrit ces
    colonnes comme des propriétés ; son état (`VehicleState`) garde aussi ce que rapportent le
    pilote ou la physique (moteur, direction, remorque, posé…) ; on le change (`updateState`,
    `replaceState`), on ne le remplace jamais. Les instantanés en envoient une vue
    (`vehicleView` avec son équipage, `stateView`, `suppliesView`). Les tirs de mitrailleuse
    déjà comptés (`shots`, pour qu'un rapport répété ne compte qu'une fois) restent un ensemble
    d'identifiants sur la fiche, propre au serveur. Leur identifiant mène à leur entité
    (`vehicleById`), et `roomVehicles` les rend dans leur ordre d'arrivée ;
  - les défenses au sol, dont le monde est la seule copie (`src/mechanics/buildable/server/structures.entities.ts`) :
    `Structure` pour ce qu'est la construction et où, `Durability` (points de vie) et `Magazine`
    (munitions, tous deux dans `src/common/server/components.ts`), `AutoTurret` (dernier tir et dernière cible) pour celles qui tirent seules, et
    `Falling` pour une construction larguée d'un Castor volant, bâtie où elle tombe. Les
    instantanés, la règle partagée (`groundCommand`, qui juge une commande sans rien changer) et
    la marche des insectes en lisent une vue ; seul ce module écrit dans le monde
    (`applyGroundChange`). Un canon anti-matériel est une seule entité, construction et poste
    d'équipement (`registerFortification`) ;
  - les postes d'équipement, dont le monde est la seule copie (`src/mechanics/station/server/stations.entities.ts`) :
    lits, radars, points de ravitaillement, DCA fixes et fortifications, avec `Station` (ce
    qu'est le poste, où, et son emplacement), `Magazine` pour ceux qui ont des munitions et
    `RapidFire` (crédit de tirs) pour la DCA rapide. Un poste garde son emplacement toute la
    partie : les joueurs le désignent par lui (postes occupés, lits), et une fortification
    retirée laisse à sa place un poste `retired` ;
  - les armes lourdes en vol (`src/mechanics/heavy-gun/server/ordnance.entities.ts` : `Launched` vers leur lancement,
    envoyé tel quel aux joueurs, oublié à l'impact signalé ou à expiration). Le serveur ne les
    fait pas voler : un lancement ne change jamais, un rebond signalé par le tireur en pose un
    nouveau (`rebound`) ;
  - les corps qui marchent sur le pont du bureau et au purgatoire, dont le monde est la seule
    copie (`src/mechanics/walking/walk-arena.components.ts`) : colonnes `Walking` (position, vitesse, cap, rayon,
    intention, place dans la file, parachute) et `WalkerCard` (vie, formulaires signés, coupe-file),
    `Walker` vers le `WalkBody` du marcheur (ce qu'il est, qui ne change pas, et ses colonnes lues
    et écrites comme des propriétés), et le lieu en étiquette (`OnDeck`, `InPurgatory`). Une âme
    de la file de Saint Pierre est son corps au purgatoire, avec `PlayerSoul`, `InsectSoul` ou
    `StaffSoul` selon ce qu'elle est (`src/mechanics/purgatory-queue/server/souls.entities.ts`) ; libérée, servie ou partie,
    elle quitte le monde. Les instantanés en envoient une vue (`arenaView`, `queueView`) ;
  - les colis parachutés (`src/mechanics/delivery/server/deliveries.entities.ts` : `Dropped` pour ce qui ne change
    pas, `ParcelFall` pour leur hauteur et leur point d'atterrissage, jusqu'à ce qu'ils
    deviennent leur engin ou leur poste) ;
  - les insectes au sol de la vague, de leur départ à la fin de la vague
    (`src/mechanics/ground-walk/server/ground-walk.entities.ts`, composants dans `src/mechanics/ground-walk/ground-creatures.rules.ts`) :
    colonnes `WalkPose` (position et cap sur le sol) et `Walk` (rang dans la vague, arrivée,
    repas, collage), et `WalkMemory` pour ce qui se nomme (appâts goûtés, rubans, mur attaqué,
    point de passage tenu). Les insectes volants n'ont pas
    d'état : leur position se calcule depuis la composition de la vague et l'heure
    (`swarmFrame`).

Côté client, un seul monde ECS (créé avec l'état du client, `src/app/client/client-state.ts`) porte les engins,
l'essaim et les corps qui marchent ; un seul composant `Model` (`src/engine/render/model-component.ts`) y
tient le modèle 3D de chaque entité, et ses autres composants choisissent les systèmes qui le
bougent. Tous les engins de la salle en sont des entités (`src/mechanics/vehicle/client/fleet.view.ts`),
avec les mêmes rigs et systèmes que le serveur, sans
règle de repos. L'engin que ce client pilote lui appartient (`setOwner` à la montée, rendu au
serveur à la descente) et y est simulé ; un aéronef reçoit les commandes de son pilote par
`Piloting`. Les autres sont des corps cinématiques à leur pose reçue. Composants d'affichage :
modèle (`Model`), dernier état reçu (`Snapshot`), pose suivie et lissée (`Follower`, absent sur
l'engin piloté), et ce que le modèle possède (`Rotors`, `Propellers`,
`ParkedWheels`, `SmokesWhenDamaged`, `WingRibbons`) décide des systèmes qui l'animent. Les
armes viennent de sa recette (`guns`, de type `VehicleGunsSpec`, `src/mechanics/machine-gun/vehicle-guns.components.ts` : tourelles, visée du pilote, salves ; munition et cadence de chaque mitrailleuse lues dans ses magasins, `magazines`),
donnée à l'entité à son apparition (`Turrets`, `PilotGuns`, `PilotTurret`, `GunRecoil`,
`AnimatedGun`) : les systèmes visent et rejouent les tirs des autres joueurs sans demander son
type à l'engin ; la visée de l'arme du pilote, locale ou rejouée, en vient aussi (`pilotAim`,
`aimPilotGun`). L'essaim aussi (`src/mechanics/swarm/client/swarm.view.ts`) : une entité par
insecte vivant (`Swarming`), placée à l'heure partagée de l'essaim (`SwarmPose`), avec le pas
parcouru depuis l'image précédente (`SwarmStep`) ; ce qu'est son modèle (lot GPU ou maillage, marcheur, mannequin, pattes,
ailes, cycle de vol) choisit ses systèmes. Les corps qui marchent aussi : le client les
reçoit des instantanés dans les mêmes composants que le serveur (`acceptArena`,
`acceptPurgatory`), sauf le mouvement de ceux qu'il simule lui-même (le sien, et les PNJ quand il
est l'hôte). Les âmes de la file de Saint Pierre y reçoivent leur modèle
(`src/mechanics/purgatory-queue/client/souls.view.ts`) : marcheur ou insecte, avec deux jeux de systèmes selon
que le joueur est dans le purgatoire ou le regarde de dehors. Le reste (combat à pied,
protocole, reste de l'état des salles du serveur) est encore l'ancien code.
Chaque image du client est un `Schedule` (`createClientSchedule`,
`src/app/client/client-schedule.ts`) sur ce monde, dans l'ordre des phases : entrées (zoom,
outil de construction, caméra à la souris), simulation (salves, ce que bougent la salle et les
autres joueurs, projectiles, marcheurs), physique (l'engin piloté en pas fixes de 1/120 s,
montré entre ses deux derniers pas ; l'âme du joueur mort), synchronisation (position du
joueur, caméras, ce qu'il vise), rendu (effets, HUD, lots d'instances, image, son). Ses
systèmes reçoivent `{ game, now }` ; la plupart appellent encore les fonctions des modules
`.frame.ts` que `client.ts` assemble.
Chaque étape du pas d'une salle est déjà un système de sa mécanique (`src/mechanics/<mécanique>/server/`),
mais la plupart lisent et écrivent encore les enregistrements de la salle plutôt que des
entités.

## Engins : autorité et physique partagée

`src/mechanics/vehicle/vehicle-physics.system.test.mjs` fait jouer un serveur, un conducteur
et un spectateur autour d'un Castor sur son rig Rapier. Le transport n'y est pas testé : un
envoi recopie la pose, les vitesses et le propriétaire sur la copie du destinataire.

1. Sans conducteur, le serveur le simule et il se pose sur place.
2. Le serveur l'envoie au conducteur et au spectateur, qui en font chacun une copie.
3. À la montée, le serveur donne l'engin au conducteur (`setOwner`).
4. Le conducteur le simule depuis la pose reçue ; le serveur ne le touche plus.
5. Le conducteur renvoie sa pose, que le serveur applique.
6. À la descente d'un engin arrêté, il revient au serveur et reste où il a été laissé ;
   quitté en mouvement, il garde sa vitesse, freins serrés et moteur coupé, puis s'endort.
7. Le spectateur, sans Rapier, ne fait que recevoir la dernière pose.
8. Chaque côté a un seul monde Rapier, avec son décor, pour tous ses engins : ceux qu'il ne
   simule pas y sont des corps cinématiques à leur pose reçue. Le Castor piloté s'arrête
   contre un autre engin (qui ne bouge pas) et contre un mur du décor.

Un rig se construit à l'origine : `spawnVehicle` place aussitôt son corps à sa pose, sinon deux
engins créés dans le même monde se chevauchent pendant le premier pas et se projettent.

### Engins sans pilote : `src/mechanics/vehicle/server/parked-vehicles.system.ts`

`EcsVehicleHost` tient, dans le monde de la salle, les engins que personne ne pilote (`sync`,
`step`, `has`, `asleep`, `body`, `kick`). Il héberge tous les engins de `VEHICLES`, dans un
seul monde Rapier, chacun sur le rig que sa recette donne (`rigVehicle`) : ce qui roule sur le
châssis de sa partie `wheels` (Castor, char, camion de DCA), avec le composant `Wheels` ; ce
qui vole sur la cellule de sa partie `flight` (`PlaneRig`, composant `Wings`) ou `rotor`
(`HeliRig`, composant `Rotor`), avec le tag `Airframe`. L'ordre d'un pas est
dans `src/mechanics/vehicle/vehicle-steps.system.ts` : les engins des autres suivent leur pose
reçue (`followReceivedPoses`), ceux du côté roulent (`driveWheels`, ce qui porte `Wheels`) ou volent (`flyAircraft`, ce qui
porte `Airframe`, donné avec `Wings` ou `Rotor`),
le monde avance une fois, puis les engins calmes se reposent.

Un engin est une seule entité de la salle pour toute sa vie (`addVehicle` à l'achat,
`removeVehicle` avec l'épave, `src/mechanics/vehicle/server/room-vehicles.entities.ts`). Être hébergé
(`hostVehicle` à l'achat et quand son pilote descend, tag `Hosted`) lui donne un rig au pas
suivant de l'hôte (`rigVehicle`, à la pose où le conducteur l'a laissé) ; un pilote qui monte
ou l'épave le lui reprennent (`unhostVehicle`), l'entité reste. Le rig écrit la pose et les
vitesses dans les colonnes ; `step` ne rapporte que le reste (`rigReport` : remorque, rotor,
posé) et l'épave, jamais les points de vie : les dégâts subis par un engin garé restent. Un hôte sans monde de salle (les tests) a son monde à lui, vidé avec lui.

- horloge à pas fixe de 1/60 s, rattrapage plafonné à 15 pas (`FixedStep`) ;
- règle de repos de ce qui roule (`restWheels`), jugée sur l'état écrit par le rig (qui ignore déjà le résidu
  horizontal d'un char garé) : un engin calme ne rapporte ni vitesse ni rotation (le résidu
  du solveur le faisait monter chez les clients) ; calme une seconde, ses corps sont arrêtés
  et endormis ; un engin endormi n'est plus rapporté, et quand tout dort le monde n'avance
  plus et l'appel s'arrête (`worldStepped`) ;
- aéronefs (`restAircraft`) : leur rig n'applique que ses forces (moteur coupé, freins serrés), Rapier les
  endort ; endormis, ils sont rapportés une dernière fois ; détruits au-delà de leur choc
  limite depuis le dernier rapport, et un hélicoptère en sortant de la pièce (`wrecked`) ;
- décor du plan et solides de la pièce dans son monde Rapier ; destruction sur chute mortelle ;
- recul d'un char garé qui tire (`kickVehicle`), qui le réveille ;
- les poses sont copiées une fois par appel, après les pas (`vehicleSteps`, puis `syncPoses`) :
  les lire dans Rapier à chaque pas coûtait 15 % de plus avec des aéronefs actifs.

Mesure faite au passage à cet hôte (6 engins de chaque type parmi Castor, char, camion, biplan
et hélicoptère, 5 essais alternés avec l'ancien hôte, depuis supprimé, sur la même machine,
médianes) : 107 ms contre 113 ms pour les 3 premières secondes simulées, 133 ms contre 128 ms
pour les 10 suivantes (24 engins sur 30 endormis dans les deux cas). L'écart est sous le bruit :
les mesures varient du simple au double d'un essai à l'autre sur cette machine.

## Migration

La coexistence avec l'ancien code est transitoire : chaque PR supprime l'ancien code de la
tranche qu'elle migre. Étapes restantes et ordre : [note du chantier](tasks/refactoring.md).

## Points ouverts

- Ordre fin des systèmes au-delà des phases, et détection de changements (concepts Flecs à
  vérifier).
- Relais des mouvements générique : des champs de composants typés (flottant 32 bits, valeur
  de [-1, 1] sur 16 bits pour les quaternions) écrits droit dans les colonnes à la réception,
  au lieu d'objets reconstruits ; à voir avec les mesures de performance.
- Réutilisation différée des emplacements, selon les mesures.
