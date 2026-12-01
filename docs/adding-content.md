# Ajouter un ennemi ou un véhicule

Liste des endroits à modifier, du domaine partagé vers le rendu. Les gardes
automatiques sont `scripts/test-registries.mjs` (tables incomplètes, nommées dans
l'erreur) et `npm run typecheck` (tables `Record<EnemyType, …>` en TypeScript).
Lancer `npm test -- registries typescript` après chaque étape, puis la suite entière.
Pour un modèle Meshy, suivre d'abord [le pipeline d'assets](asset-pipeline.md).

## Nouvelle espèce d'insecte

Domaine partagé (serveur et client) :

1. `src/waves/waves.ts` — profil dans `SPECIES` (`name`, `hp`, `size`, `speedMps`,
   `color`, `ground` pour un marcheur, `offspringOnly` pour une progéniture,
   `onDeath` pour une ponte, `powerFactor` en correction rare ; la puissance est
   calculée, jamais saisie : [équilibrage](progression.md#unité-commune)) ; vague d'apparition dans
   `ENEMY_UNLOCK_WAVE` (ordre des clés = ordre de tirage) ; coût du directeur
   historique dans `LEGACY_COST` ; `GROUND_LANES` pour un marcheur.
2. `EnemyType` est dérivé des clés de `SPECIES` (`keyof typeof SPECIES`, réexporté
   par `src/common/types.ts`) : rien à recopier. Lancer `npm run typecheck` et compléter
   chaque table `Record<EnemyType, …>` que `tsc` signale.
3. `src/common/scale.ts` — facteur de taille dans `ENEMY_SIZE_FACTORS` (rendu et collisions).
4. `src/waves/server/wave-preparation.ts` — taille de meute dans `PACKS` (espèce tirée).
5. `src/creatures/ground-creatures.ts` — gabarit `GROUND_BODY_SIZES` (marcheur) et, s'il
   attaque, `GROUND_ATTACK_DAMAGE`.

Rendu et interface :

6. Modèle : `src/<espèce>-model.ts` (+ `-data.ts` généré), puis entrée dans
<<<<<<< HEAD
   `WALKERS` (`src/creatures/walker-batch.ts`) ou `FLYERS` (`src/creatures/flyer-batch.ts`).
7. `src/waves/wave-forecast-scene.ts` — symbole dans `speciesSymbols` ;
   `src/app/client/debug-enemies.ts` — place dans `DEBUG_ENEMY_TYPES` (cartes du mode debug,
=======
   `WALKERS` (`src/walker-batch.ts`) ou `FLYERS` (`src/flyer-batch.ts`).
7. `src/wave-forecast-scene.ts` — symbole dans `speciesSymbols` ;
   `src/debug-enemies.ts` — place dans `DEBUG_ENEMY_TYPES` (cartes du mode debug,
>>>>>>> origin/main
   vérifié par `scripts/test-debug-enemies.mjs`).
8. Vérifier les cas particuliers par nom d'espèce : `grep -n "'midge'\|'spiderling'" src server`.
9. Documenter dans [le bestiaire](enemy-bestiary.md) et, si le joueur le voit, un fragment `changelog.d/` ([nouveautés](changelog.md)).

## Nouveau véhicule

Les règles de véhicule sont encore réparties par type (`type === 'flaktruck'`) ;
la garde vérifie les tables, pas les cas particuliers. Partir d'un véhicule
proche et chercher son identifiant : `grep -rn "'castor'" src server`.
`VehicleType` (`src/vehicles/fleet.ts`) est dérivé des clés de `VEHICLES` : une table
TypeScript `Record<VehicleType, …>` signale donc à `tsc` chaque entrée manquante,
sans liste de types à recopier ailleurs.

1. `src/vehicles/fleet.ts` — entrée dans `VEHICLES` (`name`, `seats`, dimensions, vol ou
   roulage ; champs décrits par `VehicleProfile`, vérifiés par `satisfies`) et,
   si le véhicule ne partage pas la place par défaut, son emplacement de
   stationnement dans `PAD_OFFSET`. Un nouveau poste s'ajoute à `SeatName` et
   `SEAT_NAMES`.
2. `src/economy/equipment.ts` — article `SHOP` de `kind: 'vehicle'` (prix, description ; forme
   `ShopItem` vérifiée par `satisfies`, clés exportées en `ShopKey`).
3. `src/economy/shop-catalog.ts` — colonne dans `SHOP_CATEGORIES`.
4. `src/economy/client/contracts.ts` — contrats d'embarquement de chaque siège (`contractKey`,
   tableau des rôles pour les sièges spécifiques).
5. Armes et réserves : `src/combat/armament.ts` (nouvelle arme lourde : entrée `HEAVY`, forme
   `HeavyWeapon`), `src/economy/logistics.ts`, `src/combat/ordnance.ts`.
6. Rendu et HUD : `src/engine/render/graphics.ts` (modèle), `src/app/client/hud.ts`, `src/economy/client/shop-thumbs.ts` ;
   postes visables de chaque siège dans `src/vehicles/seat-posts.ts` (`scripts/test-seat-posts.mjs`
   exige un poste par siège).
7. Autorité : `src/app/server/game.js` pour toute arme lourde ou règle simulée au serveur.
8. Documenter dans [la flotte](scale-fleet-weapons.md) et, si le joueur le voit, un fragment `changelog.d/` ([nouveautés](changelog.md)).
