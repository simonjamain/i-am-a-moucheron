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

1. **Table rase** (fait) : 214 → 40 tests, `node --test`, CI en deux jobs (`Docker build`
   requis, `Checks`), instructions réécrites (`AGENTS.md`, `CONTRIBUTING.md`).
2. **Vite** (fait) : remplace l'assembleur ; `three`, `bitecs` et Rapier depuis npm,
<<<<<<< HEAD
   `vendor/` supprimé ; le serveur sert `dist/` en production (`src/app/server/client-assets.ts`)
   et passe par Vite en développement ; l'aperçu `ui-review.html` est abandonné.
3. **Grand déplacement** (fait) : 306 fichiers rangés par domaine par script (`git mv` puis
   réécriture des chemins) ; `server/` absorbé dans `src/app/server/` et les `*/server/` ;
   tests à côté de leur module. Arborescence et règles : [architecture](../code-structure.md).
   Le classement client/partagé est automatique (DOM, rendu, utilisé par le serveur) :
   à corriger au fil du découpage.
4. **Cadre** : recette d'une entité dans [ECS](../ecs.md), exemple de référence `vehicles/`
   nettoyé (composants transverses `Transform`, `Motion`, `Authority` vers `engine/ecs/`).
5. **Découpage par domaine** de `client.js` et `src/app/server/game.js`, en passant chaque domaine à
=======
   `vendor/` supprimé ; le serveur sert `dist/` en production (`server/client-assets.ts`)
   et passe par Vite en développement ; l'aperçu `ui-review.html` est abandonné.
3. **Grand déplacement** : une table ancien → nouveau chemin appliquée par script
   (`git mv` puis réécriture des imports) ; `client.js` et `server/game.js` déplacés tels quels.
4. **Cadre** : `docs/architecture.md` (arborescence, où mettre quoi, recette d'une entité),
   exemple de référence `vehicles/` nettoyé (composants transverses vers `common/`).
5. **Découpage par domaine** de `client.js` et `server/game.js`, en passant chaque domaine à
>>>>>>> origin/main
   l'ECS ; d'abord l'engin piloté côté client et l'interpolation des engins distants.

## Dette connue

- Les pages de `docs/` citent encore environ 90 scripts de test supprimés à l'étape 1 (texte,
  pas des liens) : à reprendre page par page au fil du découpage par domaine.
- Défauts révélés par le typage, non corrigés (`PurchaseUI.open`…) : historique Git de
  l'ancienne note `docs/tasks/typescript-migration.md`.

## État

- Branche de travail : voir les PR ouvertes du dépôt.
<<<<<<< HEAD
- Prochaine action : étape 4.
=======
- Prochaine action : étape 3.
>>>>>>> origin/main
