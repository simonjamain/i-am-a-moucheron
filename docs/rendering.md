# Rendu (Babylon.js)

Le jeu se dessine avec **Babylon.js** sur **WebGL 2**, en modules importés un par un
(`@babylonjs/core/…`), regroupés par Vite. Le serveur ne charge pas Babylon : les règles
travaillent sur des tableaux et des `{x, y, z}`.

## Moteur, scènes, caméras

- `createEngine` (`src/engine/render/renderer.ts`) ouvre un moteur sur le canvas de la page,
  avec une densité de pixels plafonnée à `MAX_PIXEL_RATIO`. L'écran de chargement
  (`src/app/client/boot.ts`) et les vignettes de la boutique (`src/catalog/client/shop-thumbs.ts`)
  ont chacun le leur.
- `createScene` crée une scène **droitière** (y vers le haut, la caméra regarde vers −Z),
  comme les coordonnées du jeu, éclairée en lumière linéaire dans une image en demi-flottants.
- Chaque caméra qui dessine une scène reçoit `developImage` : une passe qui applique le tone
  mapping ACES et l'exposition, puis convertit en sRGB, avec un anticrénelage 4×.
- `createViewCamera` donne les caméras du joueur, de l'âme et de l'observateur : champ
  vertical de 62°, de 0,05 mm à 40 m. Sa rotation (un quaternion) dit seule où elle regarde
  et où est le haut : `lookAt(caméra, point, haut)` (`src/engine/render/scene-nodes.ts`) prend
  le haut voulu, et un code qui adoucit le haut repart de `camera.upVector`.
- `createOverlayScene` dessine par-dessus une image finie, sans l'effacer : compteur d'images
  (`src/engine/render/fps-counter.ts`), sélecteur de personnage de l'accueil
  (`src/mechanics/appearance/client/appearance-picker.ui.ts`). Ses couleurs ne sont pas
  tone-mappées, sauf demande.

## Profondeur logarithmique

Un insecte mesure quelques millimètres, le bureau quarante mètres : seule une profondeur
logarithmique tient les deux dans une image. Tous les matériaux l'activent. Babylon l'écrit
aussi dans la profondeur de clipping des sommets, ce qui repousse à environ deux mètres le
plan proche d'un grand triangle qui passe derrière l'œil (sol, murs) ; `renderer.ts` remplace
donc ce morceau de shader pour que seul le fragment l'écrive. Une caméra orthographique ne
la supporte pas : un matériau vu par une telle caméra la désactive (compteur d'images). Les
lignes (`LinesMesh`) ne la prennent pas : elles se dessinent dans un groupe de rendu ultérieur,
par-dessus la scène (`renderingGroupId = 1`).

## Matériaux

- `litMaterial` et `unlitMaterial` (`src/engine/render/materials.ts`) : PBR jamais métallique,
  éclairé ou non. Les couleurs se donnent en couleurs d'affichage (`'#rrggbb'` ou nombre) ;
  `linearColor` et `displayColor` convertissent.
- `glslMaterial` (`src/engine/render/shader-materials.ts`) : un shader écrit à la main pour ce
  que les fabriques ne savent pas dessiner (halos, bords lumineux, nuages). Il prend la
  profondeur logarithmique avec `#include<logDepthFragment>` ; le brouillard de la scène ne
  l'atteint pas.
- Une scène sans matériau par défaut chargé dessinerait un mesh nu avec le `StandardMaterial`
  de Babylon, que le jeu n'importe pas : `createScene` lui donne un `litMaterial` blanc.
- Un modèle s'estompe par `mesh.visibility` (cadavres qui tombent, fantômes), sans copie de
  matériau.

## Brouillard

`installWorldFog` (`src/world/client/world-fog.view.ts`) greffe un brouillard à deux styles sur
tous les matériaux de la scène :

- le bureau : brouillard exponentiel au carré selon la profondeur, plus la couche de nuages
  sous le plafond (hauteurs dans `src/world/office/office-fog.rules.ts`) ;
- le ciel de Saint Pierre : les objets se fondent dans la couleur du ciel dans leur direction,
  et sous le plancher de nuages.

Le style est un uniforme : passer de l'un à l'autre (`setFogStyle`) ne recompile rien.

## Instances fines

Un lot d'objets identiques (meubles du bureau, briques, traceurs, sang, fumée, insectes) est
un seul mesh avec une matrice par instance (`thinInstanceSetBuffer`).

- `instancedCopy` (`src/engine/render/geometry.ts`) en fait un mesh à géométrie propre :
  Babylon range les instances dans la géométrie, que les clones partagent.
- `showInstances` fixe le nombre d'instances dessinées et cache le mesh à zéro : sans
  instance, Babylon dessinerait le modèle seul, là où se trouve le mesh.
- `geometry.ts` importe l'extension des instances fines. Babylon 9 remplace une méthode
  dont l'extension n'est pas importée par un bouchon **muet** : tout appel est ignoré, sans
  erreur. Une nouvelle fonction de Babylon (`scene.getXxx()`, `mesh.xxx()` ajoutés par un
  module à part) demande donc son import « à effet de bord », vérifié en jeu.

## Graphe de scène

`src/engine/render/scene-nodes.ts` regroupe ce que le jeu demande au graphe de scène en plus
des méthodes de Babylon : `nodeData(node)` (les données du jeu sur un nœud, dans
`metadata`), poses dans le monde (`worldPosition`, `worldOrientation`, `toWorld`,
`worldBounds`), orientation d'un nœud (`orientationOf`, `eulerRotation`), visée (`lookAt`,
`forwardOf`), écran (`projectToScreen`, `rayFromCamera`) et retrait d'un modèle
(`disposeModel`, qui garde les géométries et matériaux partagés).

## Ombres

Un mesh porte ombre une fois marqué (`castShadow`, `src/engine/render/shadows.ts`) ; chaque
carte d'ombre (`shadowMap`) dessine les meshes marqués qui sont affichés. Sa liste de meshes
n'est réécrite que lorsque les meshes marqués changent : le `renderListPredicate` de Babylon
la vide et la remplit à chaque image, ce qui marque tous les matériaux de la scène comme
modifiés, et chacun recalculait alors la variante de son shader à chaque image (un tiers du
temps d'une image). Une carte dessinée une seule fois (`drawnOnce`, les cônes des
ventilateurs) garde le prédicat. Réglages des lumières
et des cartes : [éclairage du bureau](office-lighting.md).

## Compte des images

Tout `scene.render()` passe par `drawFrame` (`src/engine/render/renderer.ts`), qui l'entoure
de `engine.beginFrame()` et `engine.endFrame()` : c'est là que Babylon compte les images.
Sans ce compte, la passe d'ombre du soleil crée à chaque image un tampon d'uniformes qu'elle
ne libère jamais, et la mémoire du GPU grossit tant que la partie dure.

## Où est quoi

| Sujet                                             | Fichier                                                                                                                                         |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Moteur, scènes, caméras, tone mapping             | `src/engine/render/renderer.ts`                                                                                                                 |
| Brouillard du bureau et du ciel                   | `src/world/client/world-fog.view.ts`                                                                                                            |
| Bruit et phase des nuages (GLSL)                  | `src/engine/render/cloud-nodes.ts`                                                                                                              |
| Dôme du ciel, plancher et nuages du ciel          | `src/world/purgatory/purgatory-clouds.view.ts` ([purgatoire](purgatory-scene.md))                                                               |
| Contour et surbrillance d'un poste                | `src/mechanics/seating/post-highlight.view.ts` (`SelectionOutlineLayer` de Babylon)                                                             |
| Lots de créatures animés par texture de sommets   | `src/mechanics/swarm/creature-batch.view.ts`                                                                                                    |
| Rubans d'air, fumée des moteurs, zones de service | `src/mechanics/flight/air-ribbons.view.ts`, `src/mechanics/durability/engine-smoke.view.ts`, `src/mechanics/supply-point/service-zones.view.ts` |
| Parachute des corps qui tombent                   | `src/mechanics/walking/client/parachute.view.ts`                                                                                                |
| Vignettes de la boutique                          | `src/catalog/client/shop-thumbs.ts`                                                                                                             |
| Rapport « Rendu » du bouton Nouveautés            | `src/engine/render/render-info.ts`                                                                                                              |
| Outils de débogage (portées, volumes, dégâts)     | `src/app/client/debug-tools.ts`                                                                                                                 |

## Vérifier

- `npm test` : les tests qui placent des nœuds utilisent une scène sans écran
  (`scripts/test-scene.mjs`, `NullEngine`).
- `npm run e2e` : deux Chromium jouent dans une salle, sans erreur de page.
- Le rendu se juge à l'œil : une capture du jeu après chaque changement de rendu, comparée à
  la précédente.

## Limites connues

- Les matériaux GLSL ne reçoivent pas le brouillard de la scène.
- Les bouffées de fumée ne sont pas triées en profondeur entre elles.
- Les lignes (guide de largage, volumes de débogage, physique) se dessinent par-dessus tout.
- Le contour de sélection et la tuile du sélecteur mélangent en linéaire, pas en sRGB.
- Performances non mesurées sur de vraies machines.
