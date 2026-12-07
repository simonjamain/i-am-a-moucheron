# Ajouter un ennemi ou un véhicule

Liste des endroits à modifier, du domaine partagé vers le rendu. La garde
automatique est `npm run typecheck` (tables `Record<EnemyType, …>` en TypeScript : une
entrée manquante est une erreur). Lancer `npm run check` après chaque étape.
Pour un modèle Meshy, suivre d'abord [le pipeline d'assets](asset-pipeline.md).

## Nouvelle espèce d'insecte

Domaine partagé (serveur et client) :

1. Recette `src/elements/creatures/<espèce>/<espèce>.recipe.ts`, inscrite dans
   `SPECIES_RECIPES` (`src/catalog/species.ts`) sous sa clé de type :
   - `species` : `name`, `hp`, `size`, `speedMps`, `color`, `ground` pour un marcheur,
     `offspringOnly` pour une progéniture, `onDeath` pour une ponte, `powerFactor` en
     correction rare ; la puissance est calculée, jamais saisie
     ([équilibrage](progression.md#unité-commune)) ;
   - `walker` pour un marcheur : gabarit (`body`), dégâts contre une barricade
     (`attackDamage`), files côte à côte (`lanes`).
2. `src/mechanics/waves/waves.rules.ts` — vague d'apparition dans `ENEMY_UNLOCK_WAVE` (ordre des clés = ordre
   de tirage) ; coût du directeur historique dans `LEGACY_COST`. `EnemyType` est dérivé des
   clés de `SPECIES_RECIPES` (réexporté par `src/common/types.ts`) : rien à recopier. Lancer `npm run typecheck` et compléter
   chaque table `Record<EnemyType, …>` que `tsc` signale.
3. `src/common/scale.ts` — facteur de taille dans `ENEMY_SIZE_FACTORS` (rendu et collisions).
4. `src/mechanics/waves/server/wave-preparation.rules.ts` — taille de meute dans `PACKS` (espèce tirée).

Rendu et interface :

5. Modèle : `src/elements/creatures/<espèce>/client/<espèce>.view.ts` (+ `<espèce>.data.ts`
   généré), puis entrée dans
   `WALKERS` (`src/catalog/client/walker-batch.ts`) ou `FLYERS` (`src/catalog/client/flyer-batch.ts`).
6. `src/mechanics/waves/wave-forecast.view.ts` — symbole dans `speciesSymbols` ;
   `src/mechanics/waves/debug-enemies.rules.ts` — place dans `DEBUG_ENEMY_TYPES` (cartes du mode debug).
7. Vérifier les cas particuliers par nom d'espèce : `grep -n "'midge'\|'spiderling'" src server`.
8. Documenter dans [le bestiaire](enemy-bestiary.md) et, si le joueur le voit, un fragment `changelog.d/` ([nouveautés](changelog.md)).

## Nouveau véhicule

Les règles de véhicule sont encore réparties par type (`type === 'flaktruck'`) ;
la garde vérifie les tables, pas les cas particuliers. Partir d'un véhicule
proche et chercher son identifiant : `grep -rn "'castor'" src server`.
`VehicleType` (`src/catalog/vehicles.ts`) est dérivé des clés de `VEHICLES` : une table
TypeScript `Record<VehicleType, …>` signale donc à `tsc` chaque entrée manquante,
sans liste de types à recopier ailleurs.

1. Sa recette, `src/elements/vehicles/<engin>/<engin>.recipe.ts` (`name`, `seats`,
   dimensions, vol ou roulage, échelle, place de stationnement, magasins, postes d'équipage,
   caméra de poursuite ; champs décrits par
   `VehicleProfile`, `src/mechanics/vehicle/vehicle-profile.components.ts`, vérifiés par
   `satisfies`), inscrite dans `VEHICLES` (`src/catalog/vehicles.ts`). Un nouveau poste
   s'ajoute à `SeatName` et à `SEAT_NAMES` (`src/mechanics/seating/seat-names.rules.ts`).
2. Son offre en boutique dans la même recette (`shop` : prix, description, hausse par exemplaire,
   plafond ; nom de la recette sauf `shop.name`). `SHOP` (`src/catalog/shop.ts`) la reprend,
   dans la colonne Aéronefs ou Véhicules au sol selon `ground`.
3. `src/mechanics/paperwork/client/contracts.rules.ts` — contrats d'embarquement de chaque siège (`contractKey`,
   tableau des rôles pour les sièges spécifiques).
4. Armes et réserves : magasins de l'engin dans sa recette (`magazines`, que le typage rend
   obligatoire ; constructeurs dans `src/mechanics/magazine/magazine.components.ts`) ; `src/mechanics/magazine/armament.rules.ts` (nouvelle arme lourde : entrée `HEAVY`, forme `HeavyWeapon`),
   `src/mechanics/heavy-gun/ordnance.components.ts`.
5. Rendu et HUD : le modèle dans `src/elements/vehicles/<engin>/client/<engin>.view.ts`,
   ses données Meshy à côté (`<engin>.data.ts`), inscrit dans `src/catalog/client/vehicle-models.ts`,
   `src/catalog/client/shop-thumbs.ts` ; l'aide des commandes et le panneau d'équipement se
   déduisent de la recette ;
   postes visables de chaque siège dans sa recette (`posts`, `seatPost` de
   `src/mechanics/seating/seat-posts.rules.ts`, un poste par siège).
6. Autorité : la commande du serveur (`src/mechanics/projectile/server/combat.commands.ts`,
   `src/mechanics/buildable/server/buildable.commands.ts`) pour toute arme lourde ou règle simulée au serveur.
7. Documenter dans [la flotte](scale-fleet-weapons.md) et, si le joueur le voit, un fragment `changelog.d/` ([nouveautés](changelog.md)).
