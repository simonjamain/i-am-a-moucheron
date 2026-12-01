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

## Arborescence cible

```
src/
  engine/          ecs/, physics/, net/ : rien de spécifique au jeu
  common/          composants partagés par au moins deux domaines (Transform, Health…)
  <domain>/        vehicles, creatures, combat, economy, waves, characters, office, purgatory…
    *.ts           modèle partagé : composants, systèmes, règles
    client/        rendu, entrées, HUD du domaine
    server/        part serveur du domaine
  app/
    client/        point d'entrée navigateur, ordre des systèmes côté client
    server/        point d'entrée Node, salles, ordre des systèmes côté serveur
tests/ ou à côté du module : *.test.ts, lancés par node --test
```

Règles : un domaine n'importe pas un autre domaine (il passe par `common/` ou `engine/`) ;
l'ordre des systèmes de chaque côté est déclaré dans un seul fichier de `app/` ;
un petit domaine peut tenir dans un seul fichier.

## Étapes

1. **Table rase** (fait) : 214 → 40 tests, `node --test`, CI en deux jobs (`Docker build`
   requis, `Checks`), instructions réécrites (`AGENTS.md`, `CONTRIBUTING.md`).
2. **Vite** (fait) : remplace l'assembleur ; `three`, `bitecs` et Rapier depuis npm,
   `vendor/` supprimé ; le serveur sert `dist/` en production (`server/client-assets.ts`)
   et passe par Vite en développement ; l'aperçu `ui-review.html` est abandonné.
3. **Grand déplacement** : une table ancien → nouveau chemin appliquée par script
   (`git mv` puis réécriture des imports) ; `client.js` et `server/game.js` déplacés tels quels.
4. **Cadre** : `docs/architecture.md` (arborescence, où mettre quoi, recette d'une entité),
   exemple de référence `vehicles/` nettoyé (composants transverses vers `common/`).
5. **Découpage par domaine** de `client.js` et `server/game.js`, en passant chaque domaine à
   l'ECS ; d'abord l'engin piloté côté client et l'interpolation des engins distants.

## Dette connue

- Les pages de `docs/` citent encore environ 90 scripts de test supprimés à l'étape 1 (texte,
  pas des liens) : à reprendre page par page à l'étape 3, quand les chemins changent de toute façon.
- `scripts/test-*.mjs` importent `../src/…` et `../server/…` : à déplacer à côté de leur
  module à l'étape 3.

## État

- Branche de travail : voir les PR ouvertes du dépôt.
- Prochaine action : étape 3.
