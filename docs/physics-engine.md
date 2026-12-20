# Physique Havok

Tous les engins roulent ou volent sur **Havok** (`@babylonjs/havok`, WebAssembly, le même
module dans le navigateur et sous Node) : véhicules au sol (ici), [avions](plane-physics.md)
et [hélicoptères](heli-physics.md). Le décor du bureau y collisionne sur ses triangles
([collisions](collisions.md)). La marche passe par le déplaceur de personnage
(`CharacterMover`, `src/engine/physics/character-mover.ts`, utilisé par `WalkerWorld` et
`stepWalker` dans `src/mechanics/base/sortie.rules.ts`) ; la poussée entre marcheurs,
l'intégration plane et les règles des mondes restent dans `walk-arena.components.ts`. Rayons,
segments et distances contre les solides passent par `SolidQuery`
([collisions](collisions.md#ce-qui-utilise-les-triangles)) ; les volumes de tir des insectes
sont aussi dans Havok ([insectes et physique](insects-physics.md)). Le bouton « Physique »
dessine corps, ressorts et forces : [affichage de la physique](physics-debug.md).

Havok ne remplace ni l'aérodynamique (forces écrites par le jeu), ni le mouvement des ennemis.

## La façade

Le jeu n'appelle jamais les fonctions de Havok : il passe par `RigidWorld`
(`src/engine/physics/rigid-world.ts`), qui parle sa langue (corps, colliders, forces,
requêtes) :

- **Formes** : boîte, sphère, capsule, cylindre, enveloppe convexe, maillage, ou forme déjà
  construite et partagée (les meubles du décor). Un corps a ses colliders comme enfants
  d'un conteneur, ou comme forme propre s'il n'en a qu'un à son origine ; un collider sans
  corps reçoit un corps fixe à lui.
- **Forces** : Havok n'a que des impulsions. Une force ajoutée dure jusqu'à sa remise à zéro
  et s'applique en `force · Δt` avant chaque pas. La **gravité** en est une : celle de Havok
  déplace un corps un peu plus que la vitesse qu'il rapporte, et un engin tenu par ses
  ressorts rapporterait une chute constante à l'arrêt.
- **Échelle** : Havok voit le monde **10 fois plus grand** que les mètres physiques du jeu.
  Ses tolérances sont absolues, faites pour des objets d'un mètre ou plus : il freine de
  0,3 m/s² tout corps sous 0,15 m/s, et nos engins sont des jouets de quelques décimètres.
  Seule la façade convertit.
- **Cinématique** : `moveTo` donne une cible atteinte à la fin du pas suivant, puis le corps
  s'arrête (Havok garderait la vitesse et l'engin rendu au moteur s'envolerait).
- **Sommeil** : un corps que Havok endort perd sa vitesse ; le jeu peut endormir un corps qui
  ne dort jamais seul (`sleep`), réveillé par un choc.
- **Requêtes** : rayon (`solid` : un rayon qui part dans un solide le touche à 0, sinon il en
  sort), projection d'un point, recouvrement et balayage d'une forme. Un corps fixe déplacé ou
  changé de forme quitte le monde et y revient : Havok ne remet sa place dans les requêtes à
  jour qu'à son entrée.
- **Véhicule à rayons** : `RaycastVehicle` (`src/engine/physics/raycast-vehicle.ts`) suit le
  btRaycastVehicle de Bullet : un rayon et un ressort par roue, adhérence latérale, frein ou
  moteur par roue.
- **Rotule** : `createBallJoint` bloque les trois translations, sans contact entre les corps.

## Chargement

Havok (environ 2 Mo de WebAssembly) est un fichier émis par le build Vite à côté de son
script ; `loadPhysics` (`src/engine/physics/havok.ts`) le charge pendant l'écran de
chargement (`homeReady` l'attend) ; un échec est une erreur de démarrage. Sous Node, il est
lu dans le paquet. Le serveur le charge au démarrage, avant d'écouter (`loadServerPhysics`,
`src/world/office/server/office.physics.ts`) : largages et livraisons interrogent les solides
de façon synchrone.

## Unités : l'échelle humaine

La pièce est en mètres SI et un pilote y mesure environ 3 cm. La physique
travaille en **mètres humains** : un pilote (5,6 unités de modèle) mesure 1,8 m
et la gravité vaut 9,81 m/s². Tout passe par `toPhysics` / `toWorld`
(`src/engine/physics/physics-world.ts`) :

```
MODEL_UNIT      = 1,8 / 5,6                 mètres physiques par unité de modèle
WORLD_PER_METRE = ACTOR_UNIT / MODEL_UNIT   mètres du monde par mètre physique (≈ 0,0173)
```

Rendre les joueurs plus petits ne change que `ACTOR_UNIT`. Les recettes des engins
(`src/elements/vehicles/`) sont en « mètres de référence » (`maxSpeed` du Castor : 52, soit
9 m/s physiques). Une chute est mortelle au-delà d'une **hauteur** (environ 6 cm
de la pièce, `FALL_KILL_SPEED`), indépendante de la gravité.

## Modules

| Module                                                   | Rôle                                                                                                                                                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/engine/physics/physics-world.ts`                    | Unités, `PhysicsWorld` : sol et boîtes `colliders` du jeu en solides fixes (boîtes orientées en cuboïdes tournés, liste comparée à chaque pas) ; `useDecor` y copie les triangles du décor. |
| `src/elements/vehicles/castor/castor.physics.ts`         | `CastorRig` : châssis, six roues à rayon et ressort (positions et rayon tirés du modèle), conduite. Réglages : `CASTOR_PHYSICS`.                                                            |
| `src/elements/vehicles/tank/tank.physics.ts`             | `TankRig` : coque sur douze ressorts (un par galet), chenilles. Réglages : `TANK_PHYSICS`.                                                                                                  |
| `src/elements/vehicles/flak-truck/flak-truck.physics.ts` | `TruckRig` : tracteur 6x4 et remorque sur une rotule, roues à ressort. Réglages : `TRUCK_PHYSICS`.                                                                                          |
| `src/mechanics/vehicle/client/fleet.view.ts`             | `FleetView` : les engins de la salle dans le monde ECS du client ; celui qu'il conduit ou pilote y est simulé, les autres y sont des obstacles cinématiques ([ECS](ecs.md)).                |
| `src/mechanics/vehicle/server/parked-vehicles.system.ts` | `EcsVehicleHost` : monde ECS du serveur pour les engins sans pilote ([ECS](ecs.md)).                                                                                                        |

Chaque rig lit et écrit le contrat d'état commun (`p`, `q`, `v`, `omega`) ;
l'engin piloté, terrestre ou aérien, avance dans le monde ECS du client (`FleetView.drive`,
`src/mechanics/vehicle/client/fleet.view.ts`) ; `src/mechanics/vehicle/client/pilot.frame.ts` lui passe les commandes.
Les autres engins de la salle y sont des corps cinématiques à leur pose reçue : l'engin piloté
les heurte, comme sur le serveur. Le quaternion
envoyé aux autres contient roulis et tangage ; les caméras de conduite suivent la
souris, pas le châssis.

## Castor

- **Moteur** : poussée sur les six roues, `accel` 2,5 m/s² au départ, qui
  s'annule en approchant de la vitesse maximale (marge `topMargin`). Marche
  arrière à la moitié de la vitesse maximale.
- **Freins** : une commande contraire freine à 7 m/s² puis passe en marche
  arrière une fois arrêté ; sans commande, frein moteur de 1,2 m/s² et maintien
  à l'arrêt. Le frein de roue est une impulsion, pas une force : sur ce
  châssis (400 kg), une valeur `b` par roue ralentit d'environ 1,85·b m/s² ;
  `BRAKE_PER_DECEL` en tient compte.
- **Direction** (`wheelSteering`, Ackermann) : l'essieu avant braque, l'essieu
  central est le pivot, l'arrière braque en sens inverse ; la roue intérieure
  braque plus. Volant à 2,4 rad/s au plus.
- **Braquage limité par l'adhérence** (`steerLimit`) : 0,55 rad à l'arrêt, puis ce
  que tiennent les pneus (5,5 m/s² latéraux) : rayon d'environ 13 m à pleine
  vitesse.
- **Collisions** : le châssis s'arrête sur les murs sans rebond ni dégâts et glisse
  ou s'arrête selon l'angle ; masse basse, pas de retournement. Les ressorts
  (raideur 100) donnent une assiette de repos à 1,5 % de la hauteur du modèle.
- Les roues affichées déduisent leur braquage du taux de lacet
  (`wheel-kinematics.rules.ts`) : le braquage de la physique n'est pas transmis.

## Char moyen

- **Échelle** : char moyen réduit, dessiné à l'échelle 1,2 (`scale` de
  `src/elements/vehicles/tank/tank.recipe.ts`, `vehicleUnit(type)`). Par similitude de Froude, masses en taille³,
  vitesses en √taille et taux de rotation en 1/√taille : `maxSpeed` 32, pivot
  `wheels.turnRate` 1,2. Les longueurs du rig suivent `TANK_SCALE`.
- **Suspension** : douze ressorts à rayon ; affaissement d'environ 5 cm au repos
  (`sag`, 4 cm × `TANK_SCALE`), amortissement à 45 %. Le char pique au freinage, se cabre en accélérant et
  penche en virage. `rig.wheelCompression` expose chaque ressort.
- **Chenilles** : Z/S poussent ou tirent les deux chenilles ; Q/D ajoutent une
  différence de poussée à toute vitesse (asservissement du taux de lacet) ; Q ou D
  seul fait pivoter sur place. La poussée commune est limitée par l'adhérence
  (charge × 0,9, une pente de 42°) ; le glissement latéral est un frottement sec
  plus faible (0,4).
- **Accélération** : 1,2 m/s² au départ. Tant qu'une touche est appuyée, la pente
  est compensée (`slopeAssist`) : le char franchit une marche de 18 cm et bute sur
  40 cm (nez et arrière chanfreinés).
- **Frein de parking** : sans touche, au sol et sous 0,12 m/s, le char est
  immobilisé et publie une vitesse nulle.
- **Recul** : chaque obus (arme lourde marquée `kicksHull` dans `HEAVY`, `src/mechanics/magazine/armament.rules.ts`) déclenche `src/mechanics/heavy-gun/tank-recoil.view.ts` (le tube `cannonBarrel`
  recule de 0,32 unité en 0,05 s et revient en 0,55 s) et, sur la machine qui
  simule la caisse (conducteur, ou serveur si le char est vide), `TankRig.kick` :
  une impulsion de 0,35 m/s au pivot du canon.
- **Canon** : l'axe d'élévation est à la base du tube, à l'avant de la tourelle
  (`cannonGun` porte masque et mitrailleuse coaxiale, `cannonBarrel` le tube) ;
  `tankBarrelOrigin` en tient compte. Élévation de 30° au plus
  (poste `cannon` de sa recette, `crewPosts`), butée côté client seulement.
- **Vue du tireur** (`tankSight`, `SIGHT` dans `gun-sights.view.ts`) : l'œil est derrière
  (0,4) et au-dessus (0,75) du pivot, dans le repère du canon : il monte avec le
  tube et reste au-dessus du toit à toute élévation, sans suivre le recul.
- **Chenilles déformables (cosmétiques)** : un char distant n'a pas de ressorts ;
  `src/elements/vehicles/tank/track-suspension.view.ts` reconstruit le relief sous chaque essieu depuis la
  pose et les colliders, pour le char local comme pour les distants. Chaque
  chenille est découpée par `src/engine/render/tessellate.ts` (arêtes ≤ 0,3 unité) ;
  `updateSuspension` fait suivre le relief aux galets, barbotins et tendeurs
  (débattement ±0,18 unité, lissage 14/s) et déforme le brin bas
  (`beltDisplacement`). `src/elements/vehicles/tank/tank-gear.view.ts` partage les essieux avec la physique.
  Un char immobile dont les galets sont posés ne sonde plus le sol que deux fois par
  seconde, et une chenille dont le relief n'a pas changé n'est pas renvoyée au GPU.

## Camion DCA

- **Deux corps** : tracteur (130 kg) et remorque du canon (45 kg), liés par une
  **rotule** à butées souples : lacet jusqu'à 100°, tangage ±26°, roulis ±17°.
  L'état réseau porte `trailerAngle` et `trailerPitch` (bornés par
  `TRAILER_LIMITS`), pas le roulis.
- **Vitesse** : 11,4 m/s (`maxSpeed` 66, double d'un vrai camion pour le jeu),
  1,2 m/s² au départ, environ 25 s pour l'atteindre.
- **Conduite** : comme le Castor (Ackermann, braquage limité à 2,8 m/s² latéraux,
  freins, marche arrière lente) ; seul l'essieu avant braque, le tandem arrière
  et la remorque sont fixes. L'angle demandé (`steer`, volant à 1,8 rad/s, butée
  0,5 rad) voyage dans l'état : les autres joueurs voient les roues braquées,
  même à l'arrêt (`animateDrivenWheels`, `running-gear.view.ts`).
- **Remorque** : frein d'inertie qui suit celui du camion ; elle se balance à
  l'opposé du virage, pique et se cabre par rapport au tracteur, se recentre sans
  osciller et se met en portefeuille en marche arrière à pleine butée. Un ressort
  de rappel de lacet (`hitchSpring`, 300 N·m/rad) compense l'instabilité en
  marche arrière sans l'empêcher de plier.
- **Ressorts** plus souples (60) que ceux du Castor : un tracteur léger sur des
  ressorts raides rebondit et roule.

## Roues et chenilles dans les modèles

Les modèles Meshy du camion et du char sont un maillage texturé dont les pièces
sont des îlots de triangles. `scripts/split-vehicle-parts.mjs` en extrait des
pièces du rig sans toucher un triangle, une UV ni la texture (il refuse un module
déjà découpé et inscrit sa trace dans l'en-tête du module de données) :

- camion : six roues de tracteur (`wheel0…5`) et quatre de remorque
  (`trailerWheel0…3`, dans le repère de la remorque, origine à l'attelage), pivot
  au centre ; la physique lit leurs pivots et rayons ;
- char : deux chenilles (`trackL`, `trackR`), huit galets (`roadWheel0…7`), deux
  barbotins (`idler0/1`) et deux pignons (`sprocket0/1`), de l'avant vers
  l'arrière, gauche puis droite. `animateTrackedWheels` les fait tourner à la
  vitesse de leur chenille. `scripts/rig-tank-hubs.mjs` place les capuchons des
  moyeux dans la pièce de leur roue ; `scripts/rig-tank-gun.mjs` sépare masque et
  tube.

## Engins sans pilote : le serveur

Quand le pilote d'un avion, d'un hélicoptère, d'un char, d'un camion ou d'un
Castor en sort, le serveur marque l'engin `hosted` (`vehicle-exit`,
`src/mechanics/vehicle/server/vehicle.commands.ts`) et le simule avec le même rig que le client, moteur coupé et
freins serrés. Aucun client ne simule d'engin vide.

- Un monde [ECS](ecs.md) par salle (`EcsVehicleHost`, `src/mechanics/vehicle/server/parked-vehicles.system.ts`) avec un seul
  monde Havok (gravité 9,81 ; les avions ont la leur par `gravityFactor`), le décor du plan
  copié une fois (construit une fois par processus, environ 150 ms), tous les engins garés
  dedans, terrestres et avions ; les rigs demandent leur pas et le monde avance une fois
  (`PhysicsWorld.deferred` / `flush`), à pas fixe de 1/60 s. Rien n'est simulé pour un engin
  jamais utilisé.
- **Sommeil** : un avion est endormi par Havok ; un engin terrestre après une
  seconde de repos, réveillé si quelque chose le heurte. Au repos, il rapporte `v`
  et `omega` nuls (sinon le résidu du solveur ferait monter l'engin chez les
  clients). Un dormeur ne coûte rien et n'envoie plus de mises à jour. Dès qu'un
  pilote s'assoit, l'engin quitte ce monde et le client reprend l'autorité.
- **Pont de départ** : engins de départ et achetés naissent dans ce monde
  (`hosted` dès `createVehicle`), se posent et s'endorment. Pendant 5 s après sa
  naissance, un engin ne peut pas être « parti du pont » ; il ne l'est qu'après
  1,5 s continues en l'air ; un remplaçant naît décalé si un engin du même type
  occupe le pont, et pas moins de 10 s après le précédent s'il n'a jamais été
  piloté (`Game.fleet`, système `hostParked` de `src/mechanics/vehicle/server/vehicle.system.ts`).
- Le recul d'un char garé qui tire est appliqué par `EcsVehicleHost.kick`.
- Un choc au-delà du seuil de l'engin, une chute mortelle ou une sortie de la
  pièce le détruit (`hp = 0`). Les constructions des joueurs ne sont pas dans ce
  monde (seulement la pièce et le décor).

## Vérifier

`src/elements/vehicles/castor/castor.physics.test.mjs`, `src/elements/vehicles/tank/tank.physics.test.mjs`,
`src/elements/vehicles/flak-truck/flak-truck.physics.test.mjs` (unités, géométrie mesurée sur le maillage, conduite,
pivot, attelage, murs, marches, chutes), `src/mechanics/vehicle/server/parked-vehicles.system.test.mjs`,
`src/mechanics/vehicle/server/parked-aircraft.test.mjs`. Coût
mesuré sous Node : environ 0,03 ms par pas de 1/120 s pour un Castor.

Les réglages restent à valider au ressenti, à plusieurs et en réseau dégradé.
Essai en jeu : accélérer, braquer à basse puis haute vitesse, freiner, reculer,
heurter un bureau et un mur oblique (le glissement le long d'un mur oblique est
faible), tomber d'un bureau ; un autre joueur doit voir l'engin suivre le même
trajet sans saccade.
