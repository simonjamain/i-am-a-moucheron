# Refactoring — une base propre pour la performance

Le concept du jeu est validé par des parties régulières. Ce qui le gâche, ce sont les
performances (le jeu saccade au bout d'un moment) et un code où chaque retour de joueur est
risqué à implémenter. Le chantier pose la base définitive : un seul modèle ECS
([ECS](../ecs.md)), rangé en mécaniques et éléments ([architecture](../code-structure.md)), sur lequel les IA
travaillent de façon cadrée.

## Règles du chantier

- **Fonctionnalités gelées.** L'utilisateur décide de la fin du gel ; sa décision : le gel se
  lève une fois faites les étapes ci-dessous, puis vient la mesure. Elles sont faites ; la
  dernière (le pilotage) change ce que les joueurs voient bouger et se vérifie en jouant avec
  l'utilisateur avant que le gel ne se lève.
- Casser temporairement est permis ; garder deux façons de faire ne l'est pas : chaque PR
  supprime le code qu'elle remplace.
- **Jamais d'optimisation à l'aveugle** : la base en place, l'utilisateur a ouvert la mesure
  et l'optimisation des performances. Chaque optimisation part d'un scénario de mesure
  ([performances](../performance.md#mesurer)) et garde le comportement du jeu.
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

- Un seul modèle ECS : chaque salle du serveur a son monde, avancé par pas fixes de 1/30 s
  (`ROOM_SCHEDULE`), seule copie de l'état (joueurs, engins, défenses au sol, colis, postes,
  armes lourdes en vol, corps qui marchent, insectes au sol) ; le client a un seul monde
  (engins, essaim, corps qui marchent) et une image à phases (`client-schedule.ts`).
- Le code est rangé en mécaniques, éléments, monde et catalogue, contrôlé par
  `npm run check:structure` ; `client.ts` et `game.ts` ne gardent que l'assemblage et la vie
  d'une salle ([architecture](../code-structure.md)).
- Un seul transport (Colyseus en WebTransport sur UDP, secours WebSocket) ; le serveur envoie
  l'état de la salle ; les entrées réseau se lisent en `unknown` et se vérifient.
- Les recettes des éléments remplacent les tables par type pour la boutique, les
  constructions, les armes, postes, magasins et livrées ; plus de nom d'une lettre.
- Un [guide du développeur](../developer-guide.md) met une contribution sur des rails.

## Étapes faites

1. **Pilotage par le relais commun.** Chaque message de mouvement porte deux mouvements, chacun
   d'une entité : celui du joueur (`PilotMotion`) et celui de l'engin qu'il pilote
   (`VehicleMotion`), vérifiés champ par champ à l'arrivée puis relayés tels que le serveur les
   garde ; le client suit une piste par joueur et une par engin
   ([mouvements](../networking.md#mouvements)). Le mouvement d'un joueur ne recopie plus la
   pose de son engin ; sa paperasse et sa défense vivent à part (`post`). Plus aucun `any` ni
   `Untyped` dans le code. Décision : les commandes de vol (`Piloting`), l'état d'un rig
   (`Rig.state`) et le mouvement reçu par un engin (`Snapshot`) restent un objet par entité,
   remplacé ou tenu par un seul système ; les passer en colonnes ne changerait que la vitesse,
   à décider avec la mesure. Décision de l'utilisateur : pas de paquet par destinataire ni
   d'accusés ([ECS](../ecs.md), point 9).
2. **Mécaniques et éléments.** `wheels`, `flight`, `rotor`, `seating`, `builder`,
   `supply-point`, `magazine`, `machine-gun` et `heavy-gun` : la partie de la recette qui règle
   chacune est un type de la mécanique, l'objet en reçoit le composant à son apparition, et ses
   systèmes ne traitent que ce que leur requête trouve ([ECS](../ecs.md#décisions), point 3).
   Les lectures par type qui restent sont dans la dette connue et se reprennent avec leur
   mécanique.
3. **Reste de l'ancien code.** Les points mesurés du char, du D2 et du H2 sont dans leurs
   éléments, que leur recette donne aux mécaniques (`heavyGun`, `articulated`) ; le directeur
   des vagues lit la partie `wave` de chaque recette d'espèce, et la liste des insectes de
   débogage se déduit des recettes.

En cours : mesurer (durée d'image, pas du serveur, mémoire, entités, appels de dessin, taille
des messages) et optimiser, scénarios et résultats dans [performances](../performance.md).

## Cible : mécaniques et éléments

Une **mécanique** porte un comportement entier ; un **élément** n'est que sa recette, son
modèle et ce qui n'existe que chez lui ([règles](../code-structure.md#mécaniques-et-éléments)).
Une mécanique ne connaît aucun élément ; un élément ne s'appuie que sur des mécaniques.

Décision de l'utilisateur : **une recette est l'assemblage des composants de l'élément**, tout
en un : une partie par mécanique, avec ses réglages (`wheels: { rig, turnRate }` pour le Castor, le char
et le camion de DCA). À son apparition, l'objet reçoit les composants de ces parties ; ensuite
plus personne ne relit sa recette. L'aide, le panneau et les munitions près du réticule se
déduisent de ce que l'élément assemble : roues (« Z/S : avancer/reculer »), mitrailleuse au
siège (« Clic : mitrailleuse »), constructeur (« G : construire »), siège (« F : sortir »).
Aujourd'hui, `wheels`, `flight`, `rotor`, `seating`, `builder`, `supplyPoint`, `magazines`, `guns` et `heavyGun` ont cette forme ; les autres champs sont encore à plat
(`CASTOR … satisfies VehicleProfile`).

Ce qui n'existe que chez un élément reste dans l'élément et la recette le donne à la mécanique :
le châssis de chaque engin (`castor.physics.ts`, `tank.physics.ts`, `flak-truck.physics.ts`)
est le réglage de sa partie `wheels`. Les armes restent trois mécaniques : `magazine` dit, par
clé de réserve, la place qui tire, le stock et l'arme qui le consomme (une mitrailleuse, `gun`,
ou une arme lourde de `HEAVY`) ; `machine-gun` monte et rejoue les mitrailleuses (`guns`) ;
`heavy-gun` lance et simule les armes lourdes.

## Dette connue

- Les modules `.frame.ts` du client sont encore des fonctions que `client.ts` assemble et que
  le `Schedule` appelle : ils deviennent des systèmes de leur mécanique quand on la reprend.
- Rôles mêlés : des systèmes vivent dans des `.entities.ts` (`landDeliveries` dans
  `deliveries.entities.ts`), des calculs dans des `.components.ts` (`delivery.components.ts`,
  `walk-arena.components.ts`) ; ils se séparent quand leur mécanique est reprise.
- Environ 70 fichiers de mécaniques importent encore `catalog/`.
- Les corps qui marchent portent `kind` (`'player'`/`'enemy'`) dans leur identité, que la file
  du purgatoire et l'arène testent une trentaine de fois, alors que le serveur pose déjà les
  tags `PlayerSoul`, `InsectSoul` et `StaffSoul`. En faire des tags oblige les règles, qui
  reçoivent des listes de corps, à recevoir le monde : à faire avec la prochaine
  fonctionnalité du purgatoire, et à vérifier en jouant.
- Le HUD et les commandes du joueur local lisent la recette de l'engin occupé
  (`profile.wheels`, `profile.flight`, `profile.rotor` dans les `.hud.ts`, le choix conduire ou
  voler dans `pilot.frame.ts`) :
  ils passent par les composants de l'entité quand le HUD devient un système. De même pour
  `profile.builder` (aide du HUD, pose et vues de dessus dans `builder.frame.ts`) et
  `profile.supplyPoint` (aide du HUD, sphères de service tracées par `vehicle.frame.ts`), et
  des magasins (`vehicleMagazines` : munitions près du réticule, arcs de rechargement, gâchette
  de chaque place, projectile du tir local dans `gunfire.frame.ts`, lancement d'une arme
  lourde).
- La simulation des armes lourdes (`heavy-sim.system.ts`) lit encore dans `catalog/species.ts`
  la taille d'un insecte et la portée de fusée de son espèce, et `heavy-weapons.frame.ts`
  l'envergure d'un engin par son type : ils lui seront passés quand l'essaim et le HUD seront
  repris.
- `src/mechanics/magazine/logistics.rules.ts` mêle aux munitions le carburant (`burnFuel`,
  `FUEL_SECONDS`) et la portée du radar (`inRadarCoverage`) : ils rejoignent leur mécanique quand
  elle est reprise.
- L'outil de construction (`build-tool.ui.ts`, `ground-placement.rules.ts`) lit encore dans
  `catalog/` la liste des constructions et leurs modèles (`GROUND_BUILDS`, `createGroundModel`,
  `isTurret`, `isFortification`) : ils lui seront passés quand la mécanique `buildable`, qui
  les décrit, aura sa forme.
- Côté client, les sièges se lisent encore dans la recette par type (`profile.seating` : postes
  visés, touches 1–7, panneau des postes, file du purgatoire) ; côté serveur, les portières
  (`vehicleEntry`, `vehicleAccess`) aussi. Ils passent par le composant `Seating` quand ces
  modules deviennent des systèmes.
- `running-gear.view.ts` lit encore la recette par type (`wheels.turnRate`) pour animer les
  roues ; `planeSpec` et `heliSpec` construisent la cellule d'un avion ou d'un hélicoptère
  d'après son type plutôt que d'après la partie `flight` ou `rotor` qu'on leur passerait.
- Les champs du protocole JSON gardent des noms courts (`p`, `q`, `v`…), gérés dans leur codec.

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
