# Refactoring — une base propre pour la performance

Le concept du jeu est validé par des parties régulières. Ce qui le gâche, ce sont les
performances (le jeu saccade au bout d'un moment) et un code où chaque retour de joueur est
risqué à implémenter. Le chantier pose la base définitive : un seul modèle ECS
([ECS](../ecs.md)), rangé par domaine ([architecture](../code-structure.md)), sur lequel les IA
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

## Acquis

- Client regroupé par Vite ; code rangé par domaine ; tout passe `tsc` sans `@ts-nocheck`.
- `client.ts` et `game.ts` découpés en modules de domaine (`*-frame.ts` et fabriques
  `create…(ctx)` côté client, `*-methods.ts` et systèmes côté serveur) ; plus aucun domaine
  n'importe `app/`, et le serveur n'importe aucun dossier `client/`. `game.ts` ne garde que
  la vie d'une salle (entrée, départ, pas, remise à zéro, instantané, commandes).
- Les modèles 3D sont fabriqués dans leur domaine (`vehicle-models.ts`, `insect-model.ts`,
  `humanoid.ts`) ; `engine/` ne garde que des formes de base (`primitives.ts`). Plus aucun code
  partagé n'importe un dossier `client/`.
- Corps des commandes typé `Received`, instantané typé `RoomSnapshot` ; méthodes de domaine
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
   Reste, domaine par domaine, le monde ECS comme seule copie de l'état de la salle (fait :
   défenses au sol, colis, postes d'équipement, armes lourdes, corps qui marchent, engins,
   joueurs). Ensuite :
   - le mouvement d'un joueur en colonnes : son état rapporté (`state`) ne recopie plus la
     pose de l'engin qu'il pilote, qui n'est que celle de l'engin ;
   - ce qui bouge en colonnes envoyées en binaire par deltas acquittés
     (`src/engine/ecs/ecs-replication.ts`), qui remplace le relais binaire fait main du
     mouvement des joueurs (`src/engine/net/motion-wire.ts`) : un seul mécanisme ; les
     événements rares (construction, tir, livraison) en JSON fiable.
     Ces deux points changent ce que les joueurs voient bouger : ils se vérifient en jouant, avec
     l'utilisateur. L'étape 3 avance en attendant.
3. **Reste de l'ancien code** : objet `game` du client (table d'accesseurs) ; branches
   `kind ===` restantes, vers des tables ou des composants (fait : constructions au sol,
   `GROUND_BUILDS` ; postes et canons manœuvrés : portée, intervalle, fusées, rafales par
   `RapidFire` ; armes, munitions et postes d'équipage des engins, `MAGAZINES` et
   `crewPostOf` ; service payant, par composants et tables). Les plus nombreuses restantes,
   `kind === 'enemy'`/`'player'` des corps qui marchent, touchent la file du purgatoire : elles
   se font avec des tags et se vérifient en jouant. Restent ouverts les enregistrements que l'étape 2 refait : `PilotState`,
   `VehicleMotionState` et le mouvement relayé (`remoteMotion`, encore `Untyped` :
   `MotionState` ne décrit pas tout ce que les joueurs relaient).

Ensuite : mesurer sur une longue partie (durée d'image, pas du serveur, mémoire, entités,
appels de dessin, taille des messages), puis optimiser.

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
  méthodes d'une classe vers un module de domaine ; `name-listeners.mjs` nomme les écouteurs.
- `annotate-any.mjs`, `fix-index.mjs` : typage de départ.
- `rename-params.mjs`, `name-from-collection.mjs`, `rename-identifier.mjs` : renommages.
