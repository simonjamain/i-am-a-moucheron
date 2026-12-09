# Travailler sur i am a moucheron

Jeu coopératif multijoueur dans le navigateur (Babylon.js, Havok, bitecs), serveur Node
(Colyseus, WebTransport sur UDP).

## En ce moment : bascule sur Babylon, Havok et Colyseus, fonctionnalités gelées

Le jeu passe de Three.js, Rapier et du réseau maison à Babylon.js, Havok et Colyseus, sur une
seule branche fusionnée à la fin : décisions, ordre et état dans
[la note de la bascule](docs/tasks/engine-switch.md). Elle absorbe le refactoring ci-dessous.

Le concept est validé en jeu ; ce qui le gâche, ce sont les performances et un code où chaque
retour de joueur est risqué. Le chantier pose une base propre et définitive : plan, règles et
prochaine étape dans [la note du chantier](docs/tasks/refactoring.md). Toute contribution sert
ce chantier. Casser temporairement est acceptable ; laisser deux façons de faire la même chose
ne l'est pas : chaque PR supprime l'ancien code qu'elle remplace. L'utilisateur décide de la
fin du gel ; on ne mesure ni n'optimise les performances avant.

## Consignes de l'utilisateur

Une consigne de l'utilisateur qui n'est pas explicitement temporaire s'inscrit dans ces
instructions ou dans la page de `docs/` qui en traite, dans la PR qui l'applique.

## Architecture

Le [guide du développeur](docs/developer-guide.md) montre où ranger un fichier et le trajet
d'une fonctionnalité, exemples à l'appui ; les règles :

- **ECS** : tout le jeu passe dans un seul modèle entités-composants-systèmes ([ECS](docs/ecs.md)).
  Un comportement varie par composition de composants, jamais par `if (kind === …)`.
- **Mécaniques et éléments** : un comportement vit dans sa mécanique
  (`src/mechanics/<mécanique>/`), un objet du jeu dans son élément mince (`src/elements/`), qui assemble des mécaniques par sa
  recette ; le suffixe d'un fichier dit son rôle ECS (`.components.ts`, `.system.ts`…).
  Règles dans [architecture](docs/code-structure.md).
- **Confiance envers les joueurs** : aucun code anti-triche ([confiance](docs/trust-model.md)).
  Le serveur garde les règles partagées et la robustesse des entrées, rien de plus.

## Code

- TypeScript, types effacés ([TypeScript](docs/typescript.md)) ; code, noms de fichiers et
  commentaires en anglais. Textes montrés au joueur : en français, chacun au plus près de ce
  qu'il décrit (le nom d'un élément dans sa recette, une ligne d'aide dans la mécanique
  qu'elle explique), jamais dans une table de textes à part.
- **Noms parlants** : un nom dit ce que la chose est dans son contexte (`room`, `player`,
  `requestBody`, `position`, `deltaSeconds`), jamais une lettre ni une abréviation, y compris
  pour un paramètre de rappel ou un index de boucle (`vehicleIndex`, pas `i`). Seule
  exception : les conventions universelles, comme `x`, `y`, `z` pour des coordonnées. Une
  unité qui compte va dans le nom (`delaySeconds`, `distanceMetres`). Un format réseau
  compact se gère dans son codec, pas en raccourcissant les noms du code.
- Fichiers générés, jamais édités à la main : `VERSION`, `dist/`,
  `src/app/client/changelog-recent.ts`, `src/**/*.data.ts`.

## Tests

- On teste un comportement qu'on ne voit pas en jouant : réseau, autorité, physique, règles.
- On ne teste pas le texte du code source, ni des valeurs de réglage, ni un rendu.
- `npm test` lance `node --test` ; un nouveau test se nomme `<module>.test.mjs`, à côté du module, rien à
  enregistrer ailleurs. `npm run check` ajoute format, types, liens et chemins cités de la doc ; `npm run e2e`
  fait jouer deux Chromium dans une salle.

## Documentation

`docs/` décrit l'état actuel, au présent, une page par sujet ; Git garde l'historique.
Une page qui ne correspond plus au code se corrige ou se supprime dans la même PR.

## Livrer

Une PR par étape du chantier, fusionnée en squash par son auteur une fois `npm run check`
et le contrôle `Docker build` verts ([CONTRIBUTING](CONTRIBUTING.md)). Une entrée de
`changelog.d/` seulement si le joueur voit un changement ([nouveautés](docs/changelog.md)).
Nouveaux modèles 3D : validation de l'utilisateur avant toute génération Meshy
([pipeline](docs/asset-pipeline.md)).
