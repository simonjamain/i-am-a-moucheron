# Guide du développeur

À lire avant d'écrire du code. Cette page dit comment le jeu est rangé, par où passe une
fonctionnalité et comment l'écrire, avec des exemples réels à imiter. Les règles complètes
sont dans [architecture](code-structure.md), le modèle de données dans [ECS](ecs.md), et la
façon de travailler (PR, tests, docs) dans [AGENTS](../AGENTS.md).

## Le jeu en bref

- **Le serveur** (Node, `src/app/server/`) garde les salles en mémoire. Chaque salle a un
  monde ECS qui avance par pas fixes de 1/30 s (`ROOM_SCHEDULE`). Il tient les règles
  partagées : argent, achats, sièges, vagues, dégâts appliqués, constructions.
- **Le navigateur** (`src/app/client/`) simule ce que le joueur contrôle (son corps, l'engin
  qu'il pilote, ses tirs), l'envoie, reçoit l'état de la salle et le dessine.
- **Deux canaux** : les mouvements partent sans garantie, plusieurs fois par seconde, par
  le relais des mouvements ; les actions qui comptent (acheter, construire, signer) sont des
  **commandes** fiables, que le serveur accepte ou refuse avec un message pour le joueur.
  Le serveur renvoie ensuite l'**état** de la salle (un instantané JSON, `RoomSnapshot`).
- **Aucun anti-triche** : le serveur croit les joueurs ([confiance](trust-model.md)). Il
  garde les règles partagées et refuse les entrées mal formées, rien de plus.

## Où mettre un fichier

Se poser ces questions dans l'ordre ; la première qui répond oui donne le dossier.

1. Le code ne sait rien du jeu (vecteurs, réseau, rendu, ECS, Rapier) ? → `src/engine/`.
2. C'est un lieu, qui n'existe qu'une fois (le bureau, le purgatoire) ? → `src/world/`.
3. Cela n'existe que pour un objet du jeu (sa recette, son modèle 3D, ses données Meshy) ?
   → `src/elements/<catégorie>/<élément>/`, par exemple `src/elements/defenses/sugar/`.
4. C'est une table qui réunit tous les éléments d'un genre (tous les engins, toutes les
   constructions) ? → `src/catalog/`.
5. C'est un comportement (rouler, s'asseoir, construire, recharger) ? → sa mécanique,
   `src/mechanics/<mécanique>/`, par exemple `src/mechanics/buildable/`.
6. C'est l'assemblage du client ou du serveur, le HUD général, la connexion ? →
   `src/app/`.

Dans une mécanique, `client/` tient ce qui touche au DOM, au rendu ou au son, `server/` ce
qui ne tourne que sur le serveur, et la racine ce que les deux partagent. Le suffixe d'un
fichier dit son rôle : `.components.ts` (données), `.rules.ts` (calculs purs),
`.system.ts` (un système), `.commands.ts` (commandes reçues), `.entities.ts` (créer et
retrouver des entités), `.view.ts` (rendu), `.hud.ts` (part du HUD), `.recipe.ts` (recette
d'un élément)… Table complète et dépendances permises :
[architecture](code-structure.md#mécaniques-et-éléments). `npm run check:structure` vérifie
les suffixes et les imports.

## Trajet d'une fonctionnalité : poser une construction

Le joueur pose une barricade ; voici chaque étape et son fichier.

1. **Le geste.** La roue de construction, `GroundDefenseUI`
   (`src/mechanics/builder/client/build-tool.ui.ts`), suit la souris et montre l'aperçu.
   Branchée au jeu par `src/mechanics/builder/client/build-tool-setup.ui.ts`, elle envoie la
   commande : `ctx.action('ground-defense', { …, action: 'build', kind: 'barricade' })`.
2. **L'envoi.** `action` (`RoomAction`, `src/engine/net/room-command.ts`) envoie une commande
   fiable et rend `false` si le serveur refuse ; `api` (`RoomApi`) attend une réponse.
3. **La réception.** La table `COMMANDS` (`src/app/server/commands.ts`) donne un gestionnaire
   par chemin : `'ground-defense'` appelle `game.groundDefenseCommand`, écrit dans
   `src/mechanics/buildable/server/buildable.commands.ts`. La méthode est mêlée à `Game` et
   déclare ce qu'elle en lit (`this: GroundRules`).
4. **Les gardes.** `requireGame(condition, 'message')` refuse la commande ; le message
   s'affiche tel quel chez le joueur, en français. Le corps reçu est `Received` (champs en
   `unknown`), vérifié champ par champ (`isText`, `isKeyOf`, `src/engine/net/received.ts`).
5. **La règle.** `groundCommand` (`src/mechanics/buildable/ground-defense.rules.ts`) juge la
   demande sans rien changer et rend une transaction : prix, pièces posées, refus. C'est une
   fonction pure, testée seule.
6. **Le monde.** `applyGroundChange` (`src/mechanics/buildable/server/structures.entities.ts`)
   écrit les entités : `Structure`, `Durability`, `Magazine`. Ce module est le seul à écrire
   les constructions.
7. **La vie dans la salle.** Des systèmes de `ROOM_SCHEDULE` (`src/app/server/room-schedule.ts`)
   les font vivre à chaque pas : `fireTurrets` fait tirer les tourelles, `landGroundDrops`
   pose ce qu'un Castor volant a largué.
8. **Le retour.** `groundSnapshot` en fait une vue dans l'instantané (`Game.roomSnapshot`,
   `src/app/server/game.ts`), poussé aux joueurs. Le client le reçoit
   (`src/app/client/accept-snapshot.ts`) et la roue redessine les constructions depuis
   `snap.groundDefense`, avec les modèles de `src/catalog/client/ground-models.ts`.

Le client ne s'applique jamais lui-même le résultat d'une commande : il dessine ce que
l'état dit.

## Exemple 1 : ajouter une construction

Une construction se déclare ; son comportement vient de sa recette. Le sachet de sucre
(`src/elements/defenses/sugar/sugar.recipe.ts`) tient en quelques lignes :

```ts
// A sugar sachet: ground insects within its radius walk to it and stop to eat.
export const SUGAR = Object.freeze({
  name: 'Sucre',
  cost: 3,
  bait: { radius: 0.15, mealSeconds: 4 },
  build: { airdrop: {} },
}) satisfies BuildableRecipe;
```

1. Créer `src/elements/defenses/<nom>/<nom>.recipe.ts`. Sa forme, `BuildableRecipe`
   (`src/mechanics/buildable/buildable.components.ts`), dit ce qu'on peut régler : prix,
   points de vie, munitions, appât (`bait`), ruban collant (`sticky`), mur qui bloque les
   marcheurs (`build.blocksWalkers`), tracé au sol (`build.traced`). Le nom affiché sur la roue
   est `name`, en français.
2. L'inscrire dans `GROUND_BUILDS` (`src/catalog/ground-builds.ts`) : l'ordre des clés est
   celui de la roue.
3. Son modèle : une fonction dans `GROUND_MODELS` (`src/catalog/client/ground-models.ts`),
   ou un fichier `client/<nom>.view.ts` dans l'élément pour un modèle Meshy (validation de
   l'utilisateur d'abord, [pipeline](asset-pipeline.md)).
4. `npm run check`, puis l'essayer en jeu (`npm run dev`, roue de construction : G).

Un comportement **nouveau** (un appât pour les volants, par exemple) ne s'écrit pas
`if (kind === 'sucre')`. Il devient un champ de `BuildableRecipe` et un système de la
mécanique qui lit ce champ ; toute construction qui le porte en profite. Ajouter un insecte
ou un engin suit le même principe : [ajouter du contenu](adding-content.md).

## Exemple 2 : une ligne dans le HUD d'une mécanique

Chaque mécanique écrit sa part du HUD d'un engin, à partir de la recette de l'engin et du
siège occupé. La conduite des engins au sol (`src/mechanics/wheels/client/wheels.hud.ts`) :

```ts
export const wheelsHints = ({ profile, seat }: SeatHudContext): HintItem[] =>
  profile.wheels && seat === 'pilot' ? ['Z/S : avancer/reculer', 'Q/D : tourner'] : [];
```

`src/mechanics/vehicle/client/vehicle.hud.ts` réunit ces parts (`HINTS` pour l'aide en bas
à gauche, `MOTION_RAILS` et `READOUTS` pour les deux rails). Ajouter une ligne, c'est écrire
la fonction dans la mécanique qui la concerne et l'ajouter à la liste. Le texte vit avec ce
qu'il décrit, jamais dans une table de textes à part.

## Exemple 3 : un système du pas d'une salle

Les colis parachutés (`src/mechanics/delivery/`) montrent une petite mécanique complète côté
serveur. Tout est dans `server/deliveries.entities.ts` :

- les composants : `Dropped` (ce qu'est le colis, qui ne change pas, dans un `Refs`) et
  `ParcelFall` (hauteur et point d'atterrissage : des nombres, en colonnes) ;
- `dropParcel`, qui crée l'entité (`spawn`, puis `attach` pour chaque composant) ;
- `parcels`, la vue envoyée dans l'instantané ;
- le système `landDeliveries`.

Le test est à côté (`server/deliveries.entities.test.mjs`), et les calculs purs de la chute
(`deliveryHeightAt`, `deliveryLanding`) sont dans `delivery.components.ts`.

Un système est une fonction `(world, deltaSeconds, { game, room, now })`. Il déclare ce
qu'il demande au jeu par une petite interface, et le compilateur vérifie que `Game` la
fournit :

```ts
interface DeliveryRules {
  readonly solids: readonly Collider[];
  createVehicle(room: Room, type: string, origin: string, placement: Placement): unknown;
}
export const landDeliveries: RoomSystem<DeliveryRules> = (world, _seconds, { game, room, now }) => {
  for (const slot of [...slots(world, [Dropped, ParcelFall])]) {
    // … faire descendre le colis, puis en faire un engin ou un poste à l'atterrissage
  }
};
```

On l'ajoute ensuite à sa phase dans `ROOM_SCHEDULE` (`.add('rules', landDeliveries)`).
Phases, dans l'ordre : `input`, `simulate`, `physics`, `sync`, `rules`, `replicate`,
`render` ([ECS](ecs.md)).

## Exemple 4 : un module du client

Côté client, un module est une fabrique `create…(ctx)` qui déclare ce qu'elle lit du jeu
dans une interface de contexte. `client.ts` l'appelle avec `game` et ajoute ce qu'elle rend
à `game` ([le client assemblé](code-structure.md#le-client-assemblé)). Exemple court avec son
test : `src/mechanics/heavy-gun/client/explosion.view.ts` et `explosion.view.test.mjs`, dont
le test passe un contexte en valeurs simples. Chaque image du client est un ordonnanceur à
phases, `src/app/client/client-schedule.ts` : un nouveau comportement par image s'y ajoute
comme système, pas dans une boucle à part.

## Écrire le code

- **Noms** : en anglais et parlants (`vehicleIndex`, `delaySeconds`), jamais une lettre.
  L'unité qui compte va dans le nom.
- **Textes du joueur** : en français, à côté de ce qu'ils décrivent (le nom d'un élément dans
  sa recette, une ligne d'aide dans la mécanique qu'elle explique).
- **Pas de branche par type** : un comportement varie par la recette ou par les composants
  d'une entité, jamais par `if (type === …)` dans une mécanique.
- **Données ECS** : ce qu'un système parcourt (positions, vitesses, PV, minuteries) est un
  champ numérique de composant ; `Refs` garde les objets (modèle 3D, corps Rapier) et ce qui
  ne change pas ([ECS](ecs.md#décisions)).
- **Entrées** : tout ce qui vient du réseau se lit en `unknown` et se vérifie.
- **Types** : TypeScript à types effacés ([TypeScript](typescript.md)). Une table indexée
  par type d'engin ou d'insecte est un `Record<VehicleType, …>` : `tsc` signale chaque
  entrée manquante.
- **Tests** : ce qu'on ne voit pas en jouant (réseau, autorité, physique, règles), dans
  `<module>.test.mjs` à côté du module. Pas de test du texte du code, d'une valeur de réglage
  ou d'un rendu.

## Vérifier et livrer

- `npm run dev` : le jeu en local avec rechargement (port 3000).
- `npm run check` : format, types, tests, liens de la doc, structure. Doit être vert.
- `npm run e2e` : deux Chromium jouent dans une salle (réseau réel).
- Une PR par sujet, docs mises à jour dans la même PR ; une entrée `changelog.d/` si le
  joueur voit un changement ([nouveautés](changelog.md)). Détails :
  [AGENTS](../AGENTS.md) et [CONTRIBUTING](../CONTRIBUTING.md).

## Ce qui n'est pas encore à la cible

Le [chantier de refactoring](tasks/refactoring.md) est en cours : certains fichiers ont
encore une forme provisoire. Ne pas les prendre pour modèle.

- **`.frame.ts`** : des fonctions par image, appelées par les systèmes du client. Un
  nouveau comportement s'écrit en système, pas dans un `.frame.ts`.
- **Recette relue par type** (`VEHICLES[vehicle.type]`, une trentaine d'endroits) : la cible
  est la recette lue une fois, quand l'objet apparaît, pour lui donner ses composants ; un
  système ne traite ensuite que les objets que sa requête trouve ([ECS](ecs.md#décisions),
  point 3). Modèle à suivre : les roues (`src/mechanics/wheels/`).
- **Mécaniques qui importent `src/catalog/`** (environ 70 fichiers) : toléré, à réduire. Un
  nouveau fichier lit plutôt ce qu'il lui faut dans la recette qu'on lui passe.
- **Rôles mélangés** : des systèmes rangés dans un `.entities.ts` (comme `landDeliveries`,
  la cible est un `.system.ts` par système), des calculs dans un `.components.ts` (comme
  `delivery.components.ts` ou `walk-arena.components.ts`, la cible est un `.rules.ts`).

## Pièges connus

- **Fichiers générés** : `VERSION`, `dist/`, `src/**/*.data.ts`,
  `src/app/client/changelog-recent.ts`. Les régénérer, jamais les éditer.
- **Ordre de démarrage du client** : un module ne lit, pendant sa création, que ce que les
  modules créés avant lui ont donné ; le reste, il le lit quand il tourne.
- **Tableaux des composants** : une boucle relit `Field.array` à chaque passage, sans le
  garder (il est remplacé quand le monde grandit).
- **Emplacement d'entité réutilisé** : `attach` efface les anciennes valeurs ; écrire
  directement dans un tableau ne le fait pas.
- **Échelle** : le décor est en mètres réels, les personnages et engins en mètres de
  référence multipliés par le ratio de carte ([échelle](scale-fleet-weapons.md#échelle)).
- **Modèles 3D** : aucune génération Meshy sans validation de l'utilisateur.
