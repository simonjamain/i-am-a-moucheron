# Entités, composants, systèmes (ECS)

> **Brouillon de conception, à valider avant tout code.** Ce document fixe l'architecture
> cible du jeu ; rien n'est encore migré. Il décrit les décisions prises, puis les points
> ouverts. Une fois validé, il décrit l'état actuel et l'ancien code disparaît de la carte.

## Pourquoi

La performance est au cœur du gameplay (essaims, projectiles, véhicules) et le code actuel
varie les comportements par branches (`kind === 'gatling'`), dans des fichiers de plusieurs
milliers de lignes (`server/game.js`, `src/client.js`). Une entité est ici **ce que ses
composants disent qu'elle est** : un nouveau type s'ajoute par déclaration, sans toucher au
code générique.

## Vocabulaire

| Terme     | Définition                                                                                  |
| --------- | ------------------------------------------------------------------------------------------- |
| Entité    | Un identifiant entier, stable et partagé entre client et serveur. Aucune donnée ni méthode. |
| Composant | Des données pures, rangées par champ : `Health.hp`, `Ammo.count`, `Transform.x`…            |
| Système   | Une fonction qui parcourt toutes les entités ayant un jeu donné de composants.              |
| Monde     | L'ensemble des entités et des stockages ; un par salle côté serveur, un côté client.        |

## Décisions

1. **Tableaux denses dès le début.** Chaque champ numérique d'un composant est un tableau typé
   (`Float32Array`, `Uint16Array`…) indexé par une table dense d'entités. Pas d'allocation par
   entité ni par image ; les systèmes parcourent des blocs contigus.
2. **Le composant est son propre stockage, avec `get`/`set`.** Le code lit et écrit par
   `health.get(e)` et `health.set(e, hp)`, sans passer par le monde (pas d'indirection, typage
   par composant) et jamais par indice brut ; le stockage reste modifiable sans toucher aux
   systèmes. Les boucles chaudes parcourent les tableaux par blocs (`health.hp[i]`).
   Priorité : performance, puis lisibilité.
3. **Variation par composition.** Pas de `kind === '…'` dans un système : une tourelle Gatling
   est une entité avec une cadence rapide, pas un cas particulier du système de tir.
4. **Rapier reste maître des corps dynamiques.** Un composant `Body` porte seulement le
   _handle_ du corps. Un système `PhysicsStep` avance Rapier, puis `PhysicsSync` recopie en un
   passage la pose des corps éveillés vers `Transform`. Le sens de copie est unique (Rapier
   vers `Transform`) ; les forces passent par des commandes appliquées avant l'étape. Les
   entités sans corps (insectes au sol du serveur, tourelles posées, projectiles) écrivent
   `Transform` directement.
5. **Autorité par composant.** `Authority { owner }` désigne un joueur ou le serveur. Seul le
   propriétaire exécute les systèmes de simulation de l'entité et réplique ses composants ;
   les autres n'exécutent que l'interpolation. **La propriété ne change qu'à la montée à bord
   et à la descente d'un engin** (l'engin sans pilote revient au serveur, `parked-host.ts`) ;
   un contact entre joueur et objet physique ne la transfère pas.
6. **Transfert d'autorité explicite et complet.** Une seule opération emporte l'état entier
   (pose, vitesse remise à zéro pour un engin au repos, corps endormi). Les bogues de passage
   de main (engin qui flotte, vitesse résiduelle d'un engin à l'arrêt) viennent de transferts
   partiels.
7. **Client et serveur partagent le modèle.** Les composants et les systèmes de règle partagée
   vivent dans `src/`, importés des deux côtés ; le rendu et les entrées restent côté client,
   la salle et l'argent côté serveur. Aucun anti-triche ([confiance](trust-model.md)).
8. **Réseau par deltas de composants.** Seuls les composants répliqués et modifiés partent, au
   format compact des [corps partagés](walking-network.md) ; les entités distantes s'affichent
   interpolées (`PoseSmoother`, `MotionTrack`).

## Identifiants

- **Local : indice et génération dans un entier de 32 bits, 20 bits d'indice et 12 de génération**
  (la répartition de 32 bits d'EnTT, `entity.hpp`). La génération augmente à chaque réutilisation
  de l'emplacement ; la valeur « tous les bits à 1 » n'est jamais produite et sert de marqueur nul.
  `world.alive(id)` compare la génération à celle de l'emplacement.
- **Réseau : un `NetId` attribué par le serveur**, de même format, relié à l'identifiant local par
  une table propre à chaque côté (pratique d'Unity Netcode for Entities, où le `ghostId` est
  recyclé et l'unicité demande un second élément, le `spawnTick`). Ici la génération joue ce rôle.
- **Référence reçue avant son entité** : le client garde le `NetId` en attente et le résout à
  l'arrivée de l'entité. Un fil Unity signale qu'une telle référence peut rester nulle sans jamais
  se corriger.
- **Réutilisation différée (à décider avec des mesures).** Quake refuse de réutiliser un
  emplacement libéré depuis moins de 0,5 s (`ED_Alloc`, `sv.time - e->freetime > 0.5`, avec une
  exception pendant les 2 premières secondes) pour qu'un client ne croie pas qu'une entité s'est
  transformée en une autre. Mirror (file avec délai) et une demande sur le forum Photon vont dans le
  même sens ; un rapport Launchpad déconseille de recycler un identifiant dont la destruction est
  encore en transit. Avec une génération, un nouvel occupant a un `NetId` différent : la quarantaine
  ne protège que du recoupement de la génération (4096 réutilisations du même emplacement).
  Aucune durée standard n'est documentée ; 0,5 s est le seul chiffre trouvé.

Sources : [EnTT `entity.hpp`](https://raw.githubusercontent.com/skypjack/entt/master/src/entt/entity/entity.hpp),
[Quake `pr_edict.c`](https://raw.githubusercontent.com/id-Software/Quake/master/WinQuake/pr_edict.c),
[Unity Netcode, `ghostId`](https://docs.unity3d.com/Packages/com.unity.netcode@1.1/api/Unity.NetCode.GhostInstance.ghostId.html).

## Ajouter un type d'entité

1. Déclarer ses composants dans un module de `src/` (données seules).
2. Décrire le type dans la table des définitions : composants initiaux et valeurs.
3. Réutiliser les systèmes existants ; n'en écrire un nouveau que pour un comportement
   nouveau, dans son propre fichier.
4. Ajouter un test sous Node qui crée l'entité et fait tourner les systèmes.

L'exemple de référence est la première tranche migrée (les tourelles) ; copier ce qui
marche vaut mieux que suivre une règle.

## Périmètre : tout le jeu, un seul système

Pas de cohabitation durable entre une architecture à objets et l'ECS : le but est un système
unique, que l'on n'aura pas à refactorer à nouveau. Tout le jeu y entre, engins pilotés compris
(`PlaneRig`, `HeliRig`, `TankRig`, `CastorRig`, `TruckRig`), puisque ce sont eux qui éprouvent les
points durs : Rapier, transfert d'autorité, réplication. Le style reste lisible pour qui préfère
les classes : un composant est un objet de stockage (`health.get(e)`), un système est une classe
avec `update(dt)` ; ce qui disparaît est l'héritage de comportement.

Le réseau est un goulot de première classe, au même titre que le calcul : la réplication par
deltas de composants, la priorité par intérêt et la quantification sont conçues avec le modèle
de données, pas ajoutées après.

## Engins sans pilote (`parked-host.ts`)

La physique du serveur est celle du client : les mêmes rigs, pilotés sans interface. Le module
actuel mélange six responsabilités qui se séparent sans attendre l'ECS :

1. le monde Rapier (création, décor, avancement, vidage différé) ;
2. le registre des engins simulés (`sync`) ;
3. la fabrique de rigs par type ;
4. l'horloge à pas fixe avec rattrapage plafonné ;
5. le sommeil (compteur de calme, vitesse résiduelle remise à zéro, mise en veille) ;
6. la règle de destruction et le rapport d'état.

Les points 1, 4 et 5 sont communs au client et au serveur ; le point 3 devient une table de
définitions par type, sans `if` en chaîne ; seul le point 2 est propre au serveur (les engins
dont il est propriétaire). Hypothèse à vérifier : des composants `Rest` et `Crash` partagés,
valables seulement si plusieurs types d'entités en ont besoin.

## Migration

La coexistence avec l'ancien code est transitoire : une tranche à la fois, et chaque PR
supprime l'ancien code de la tranche qu'elle migre. Pour que le modèle n'ait pas à être
refait, il est validé d'abord sur ses cas les plus durs, avant toute migration large :

1. un engin piloté (Rapier, transfert d'autorité à la montée et à la descente, réplication) ;
2. un type très nombreux (créatures au sol : stockage dense, réplication, interpolation).

Viennent ensuite les tourelles, les projectiles, le reste des engins, puis `server/game.js` et
`src/client.js` par domaine. Chaque tranche se mesure avant et après
([performance](performance.md)) ; les traces d'une session de jeu servent de référence.

## Points ouverts

- Format exact de la table d'indices (identifiants dispersés ou entités regroupées par type).
- Réutilisation des identifiants d'entités détruites (génération pour éviter les références
  périmées).
- Découpage des modules entre `src/` partagé, `server/` et `client`.
- Quels composants sont répliqués, à quelle cadence, avec quelle quantification.
