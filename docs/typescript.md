# TypeScript

Tout le code écrit à la main est en TypeScript, sans étape de compilation : les types
s'effacent à l'exécution. Seule exception, le point d'entrée du serveur,
`src/app/server/index.js`.

## Types effacés, pas de compilation

- **Node** (≥ 22.18, image Docker en Node 24) exécute directement les `.ts` par effacement des
  types (_type stripping_) : serveur, tests et scripts importent un `.ts` comme un module
  ordinaire. Node 22 affiche un `ExperimentalWarning` à l'effacement ; il est sans effet.
- **Navigateur** : Vite (`vite.config.ts`, racine `src/`) compile et regroupe le client dans
  `dist/` (`npm run build`) ; en développement (`npm run dev`), le serveur de jeu passe par Vite
  en mode middleware.
- **Vérification** : `npm run typecheck` (`tsc`, aucune émission), compris dans
  `npm run check`. Mode `strict` et `noUnusedLocals` : une importation ou une variable qui ne
  sert plus se supprime.

## Règles d'écriture

1. **Syntaxe effaçable uniquement** (`erasableSyntaxOnly`) : pas d'`enum`, de `namespace` à
   valeur, de propriétés de paramètres de constructeur (`constructor(private speed)`), ni
   d'`import x = require()`. On écrit des objets `as const` et des unions de chaînes.
2. **Imports avec extension réelle** : `import { MAP } from './scale.ts'`. Un import de types
   s'écrit `import type { Vec3 } from './types.ts'` (`verbatimModuleSyntax`).
3. **Three.js** : un seul nom, `THREE`, pour les valeurs et les types. Le code partagé reçoit
   l'espace de noms en paramètre, `THREE: Three` (`src/common/types.ts`, le build WebGPU, qui
   contient aussi les classes de base et `THREE.TSL`), car le serveur ne charge pas Three.js ;
   ses types viennent de `import type * as THREE from 'three/webgpu'`. Le paramètre ne masque
   pas les types : TypeScript les cherche dans l'espace des types. Import d'exécution :
   `import * as THREE from 'three/webgpu'` aux points d'entrée.
4. **Champs de classe** déclarés (`samples: ClockSample[];`) avant le constructeur.
5. **Tables exhaustives** : une table par type d'ennemi ou d'engin se type
   `Record<EnemyType, …>` ou `Record<VehicleType, …>`, pour que `tsc` liste chaque table à
   compléter lors d'un ajout. Le type se dérive des clés du registre
   (`EnemyType`, dérivé de `SPECIES_RECIPES` dans `src/catalog/species.ts`), jamais d'une
   union recopiée.
6. **Type d'une fabrique** : on exporte `ReturnType<typeof fabrique>` depuis son module
   (`export type Primitives = ReturnType<typeof createPrimitives>`) et on le restreint chez
   l'appelant (`Pick<Primitives, 'box' | 'cylinder'>`) plutôt que de recopier les signatures
   dans une interface locale.
7. **Pas de `any`** : `Untyped` (`src/common/types.ts`) nomme les rares valeurs qu'on ne type
   pas encore ; une entrée réseau se reçoit en `unknown` et se vérifie (`Received`,
   `src/engine/net/received.ts`).

## Données générées

Les modules de données produits par les importeurs (`src/**/*.data.ts` : modèles Meshy,
personnages, ancres des engins) sont des `.ts` **sans annotation** : `tsc` infère leurs types
littéraux et Vite les regroupe comme les autres modules. Les scripts `scripts/import-*.py` et
`scripts/rig-*.mjs` les écrivent ; on ne les édite jamais à la main, on les régénère
([pipeline des modèles](asset-pipeline.md)).

## Pièges connus

- Un champ de classe déclaré sans valeur (`tick?: () => void`) reste `undefined` à
  l'effacement : lui donner une valeur par défaut change le comportement.
- Un worker (`new Worker(new URL('./wave-ground.worker.js', import.meta.url))`) garde son URL
  servie en `.js` ; son fichier source est en `.ts`.
- Les tests passent souvent un faux `document` sans `createElementNS` ni `activeElement` : on
  type ce paramètre par une petite interface locale plutôt que `Document`, pour garder ces
  tests exécutables.
