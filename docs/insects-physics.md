# Insectes et physique

Ce qui, chez les insectes, passe par le moteur [Havok](physics-engine.md) et ce qui reste
calculé par le jeu.

| Sujet                        | Où                                                                             | Calcul                                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Volumes de tir               | `insect-hitboxes.rules.ts` (`InsectHitboxes`)                                  | **Havok** : un collider sans corps par insecte vivant, replacé sur son modèle quand un tir passe près de lui.         |
| Cibles du ciel du purgatoire | `sky-targets.rules.ts` (`SkyTargets`)                                          | **Havok** : une sphère par âme d'insecte, Saint Pierre et le garde VIP, dans un monde `InsectHitboxes`.               |
| Insectes volants             | `waves.rules.ts` (`swarmFrame`, `flockDisplacement`), `routes.rules.ts`        | Position en forme fermée depuis identifiant, route et heure du serveur : identique chez tous, sans état.              |
| Tracé des routes             | `routes.rules.ts`, `route-navigation.rules.ts` (`blockedSegment`, `floorPath`) | Segments contre les **boîtes** (décor compris, sans ses triangles), A\* sur une grille de 16 cm pour la route au sol. |
| Insectes au sol              | `ground-creatures.rules.ts`, `ground-navigation.rules.ts`                      | Serveur seul, à état : appâts, repas, rubans, barricades ; champs de flux (`GroundFlow`) sur une grille.              |
| Obus lourds, proximité       | `heavy-sim.system.ts`                                                          | Segment contre la sphère de chaque insecte à l'heure du sous-pas (phase large `sweptSphereMayTouch`).                 |
| Âmes ennemies du purgatoire  | `purgatory-queue.rules.ts`                                                     | Une place par formule, sans collision entre elles ([file du purgatoire](purgatory-queue.md)).                         |

## Volumes de tir

`InsectHitboxes` donne à chaque insecte vivant, volant ou au sol, une sphère (moucheron) ou une
capsule le long du plus long rayon de l'ellipsoïde de l'espèce (autres espèces, tolérance
comprise). Un rayon (`nearest`) ou une explosion (`within`) les interroge tous à la fois. Ils
ne servent qu'aux tirs (et, dans le ciel du purgatoire, aux explosions) : aucune collision n'est
simulée, ni entre insectes ni avec les joueurs. Le bouton « Volumes » les dessine
([affichage de la physique](physics-debug.md)).

Un volume ne bouge que si une question peut le toucher : `sync`, à chaque image, ne tient que
la liste des insectes en jeu ; avant un rayon ou une explosion, seuls les volumes proches du
trajet sont replacés sur leur modèle, là où l'insecte se trouve ou là où son collider était
resté (`settle`). Une image sans tir ne déplace rien, et une rafale ne déplace que les insectes
sur son chemin : replacer les 900 volumes d'une vague à chaque image coûtait environ 0,8 ms.
Les volumes sont rangés une fois par image dans une grille (`locate`), par l'endroit où ils
doivent être et par celui où leur collider est resté : un tir ne regarde que les cases qu'il
traverse, au lieu de comparer chaque balle en vol à chaque insecte.
`src/mechanics/insect-hits/insect-hitboxes.rules.test.mjs` vérifie qu'un tir rencontre les
mêmes insectes qu'avec tous les volumes replacés.

Les âmes du purgatoire n'ont pas de détection d'obstacles entre elles : toutes sont montrées, y
compris au-delà du bord du nuage, et seul le joueur est arrêté par elles.

## Confiance et réseau

Les insectes volants sont calculés par chaque client depuis l'heure du serveur (aucun état à
relayer) ; les insectes au sol par le serveur seul, car leur simulation est à état
([performances](performance.md#choix-darchitecture)). Dégâts et impacts sont déclarés par le
tireur ([confiance](trust-model.md)).

## Vérifier

Aucun test automatique : volumes de tir et cibles du ciel se jugent avec la vue de debug
des volumes ([debug physique](physics-debug.md)).
