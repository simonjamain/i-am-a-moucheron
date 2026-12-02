# TypeScript : fonctionnement et migration

Le code passe progressivement de JavaScript à TypeScript, module par module, sans
bundler ni étape de compilation. Objectif final : plus aucun `.js` écrit à la main
dans `src/`, `server/` et `scripts/`. L'état et la prochaine étape sont suivis dans
[la note du chantier](tasks/refactoring.md).

## Principe : types effacés, pas de compilation

- **Node** (≥ 22.18, image Docker en Node 24) exécute directement les `.ts` par
  effacement des types (_type stripping_) : serveur, tests et scripts importent
  `../src/scale.ts` comme un module ordinaire. Node 22 affiche un
  `ExperimentalWarning` à l'effacement ; il est sans effet.
- **Navigateur** : Vite (`vite.config.ts`, racine `src/`) compile et regroupe le client
  dans `dist/` (`npm run build`) ; en développement (`npm run dev`), le serveur de jeu
  passe par Vite en mode middleware.
- **Vérification** : `npm run typecheck` (`tsc`, aucune émission). `tsconfig.json`
  ne contrôle que les `.ts` ; les `.js` restants sont lus pour l'inférence
  (`allowJs`) sans être vérifiés (`checkJs: false`).
- `scripts/test-typescript.mjs` (dans `npm test`) exécute `tsc`, interdit un même
  module en `.js` et `.ts` et vérifie que chaque asset servi depuis un `.ts` est du
  JavaScript valide.

## Règles d'écriture

1. **Syntaxe effaçable uniquement** (`erasableSyntaxOnly`) : pas d'`enum`, de
   `namespace` à valeur, de propriétés de paramètres de constructeur
   (`constructor(private x)`), ni d'`import x = require()`. Utiliser des objets
   `as const` / `Object.freeze` et des unions de chaînes.
2. **Imports avec extension réelle** : `import { MAP } from './scale.ts'`. Les
   imports de types s'écrivent `import type { Vec3 } from './types.ts'`
   (`verbatimModuleSyntax`). Les URL absolues du navigateur dans `client.js`
   (`'/scale.js'`) restent en `.js`.
3. **Three.js** : un seul nom, `THREE`, pour les valeurs et les types. Le code partagé reçoit
   l'espace de noms en paramètre, `THREE: Three` (`src/common/types.ts`, le build WebGPU, qui
   contient aussi les classes de base et `THREE.TSL`), car le serveur ne charge pas Three.js ;
   ses types viennent de `import type * as THREE from 'three/webgpu'` (`@types/three` r187).
   Le paramètre ne masque pas les types : TypeScript les cherche dans l'espace des types.
   Import d'exécution : `import * as THREE from 'three/webgpu'` aux points d'entrée.
4. **Champs de classe** déclarés (`samples: ClockSample[];`) avant le constructeur.
5. **Tables exhaustives** : typer `Record<EnemyType, …>` ou `Record<VehicleType, …>`
   pour que `tsc` liste chaque table à compléter lors d'un ajout. Quand le registre
   est lui-même en TypeScript, dériver le type de ses clés
   (`export type VehicleType = keyof typeof VEHICLES`, objet vérifié par
   `satisfies Record<string, VehicleProfile>`) plutôt que de recopier une union
   dans `src/common/types.ts` (fait pour `EnemyType`, dérivé de `SPECIES` dans `waves.ts`
   et seulement réexporté par `src/common/types.ts`). Voir
   [ajouter du contenu](adding-content.md).
6. **Type d'une fabrique** : exporter `ReturnType<typeof fabrique>` depuis son module
   (`export type Graphics = ReturnType<typeof createGraphics>` dans `graphics.ts`) et le
   restreindre chez l'appelant (`Pick<Graphics, 'box' | 'cyl'>`) plutôt que recopier les
   signatures dans une interface locale.
7. **Comportement identique** : une migration ne change ni la logique ni les
   allocations des chemins chauds. Préférer `readonly number[]` à une conversion
   (`Array.from`) quand une fonction reçoit des tableaux.

## Données générées

Les modules de données produits par les importeurs (`src/*-data.ts`, Meshy et
personnages ; `src/vehicles/vehicle-anchors.ts`) sont des `.ts` **sans annotation** : `tsc`
infère leurs types littéraux (≈ 14 Mo, `npm run typecheck` reste sous la seconde
avec `tsc` 7) et Vite les regroupe comme les autres modules. Les scripts
`scripts/import-*.py`, `split-vehicle-parts.mjs` et `rig-*.mjs` écrivent
directement ces chemins `.ts`. Ne jamais les éditer à la main ; les régénérer.

## Migrer un module

Renommer le fichier en `.ts` avec `git mv`, corriger les imports qui le citent, puis
ajouter les types jusqu'à ce que `npm run typecheck` passe. Restent en `.js` :
`src/app/client/client.js`, `src/app/server/game.js` et `src/app/server/index.js`, qui
seront découpés par domaine plutôt que migrés d'un bloc.

## Pièges connus

- Un test qui lit le texte d'un module et l'exécute (`new AsyncFunction(source)`)
  doit d'abord effacer les types avec `stripTypeScriptTypes` (exemples :
  `scripts/test-loading-exit.mjs`, `scripts/test-dense-swarms.mjs` pour `swarmFrame`).
- Pour un gros lot, répartir les fichiers entre agents, chacun limité à ses
  fichiers, sans modifier `src/common/types.ts` en parallèle. Contrôle de
  non-régression : effacer les types, passer Prettier et comparer à l'ancien `.js`
  (`git show <base>:src/<m>.js`). Seuls des champs de classe déclarés ou des alias
  doivent apparaître.
- Les tests passent souvent un faux `document` sans `createElementNS` ni
  `activeElement` : typer ce paramètre par une petite interface locale
  (`BankDocument`) plutôt que `Document`, pour garder ces tests exécutables.
- Un champ de classe déclaré (`tick?: () => void`) reste `undefined` à l'effacement :
  ne pas lui donner de valeur par défaut, sinon le comportement change.
- Les propriétés DOM typées `string` reçoivent parfois des nombres (`input.min = 0`) :
  garder la valeur d'origine sous `as unknown as string` plutôt que convertir, et
  signaler la conversion à faire dans une contribution dédiée.
- Le typage révèle des défauts (une liste d'aide qui contenait `false`) : les
  corriger à part, avec un test de régression et une entrée de changelog, jamais
  silencieusement pendant la migration.
- Un objet construit en deux temps (littéral puis `x.travelSpeed = …`) garde son
  ordre de clés, visible dans les instantanés JSON : typer le brouillon, puis
  `Object.assign(brouillon, { champ: … })` plutôt que réordonner le littéral.
- Un worker (`new Worker(new URL('./wave-ground-worker.js', import.meta.url))`)
  garde son URL servie en `.js` ; seul son fichier source devient `.ts`.
