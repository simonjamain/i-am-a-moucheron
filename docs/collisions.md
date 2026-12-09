# Collisions sur les triangles du décor

Le décor du bureau (objets du Cartoon Office Pack, voir
[plans de bureau](office-layouts.md)) collisionne sur les **vrais triangles** de
ses modèles : à l'échelle d'un moucheron, chaque surface compte (rase-mottes,
atterrissage sur une chaise, pose sur une photocopieuse).

## Monde du décor

`DecorCollision` (`src/world/office/office-collision.physics.ts`) crée un monde Havok par plan, avec
un collider fixe en triangles par objet posé (un maillage construit une fois par modèle et
partagé), à sa position et sa rotation ; Havok garde sa propre structure d'accélération. Le monde est à
l'échelle humaine (`toPhysics`, [physique Havok](physics-engine.md)) ; les
requêtes prennent et rendent des mètres du jeu :

- `raycast` : impact le plus proche (tout le décor ou un objet), normale tournée
  vers le rayon ;
- `nearest` : point le plus proche ;
- `surface` / `clear` : appui plan et volume libre d'une emprise de pose ;
- `touches`, `supportBelow` et `sweptHitsDecor` : contact, appui sous un point et
  segment balayé ;
- `addTo(world)` : copie les colliders dans un autre monde Havok
  (`PhysicsWorld.useDecor`).

Le client construit ce monde dès que Havok est chargé, puis à chaque changement
de plan (`office.buildDecor`, `office.decor`). Le serveur en construit un par plan
et par processus pour les engins sans pilote (`decorFor`, `src/world/office/server/office.physics.ts`).
Les boîtes des objets du pack (marquées `decor` par `layoutPieces`) sont ignorées
dès que le monde du décor existe.

| Modèles                                                                                                            | Forme                                                                           |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Tous par défaut (meubles, objets de bureau, clavier et touches, photocopieuse et sa fente de sortie, ventilateurs) | triangles du modèle                                                             |
| Piles de feuilles, boules de papier                                                                                | boîtes de `office-props.rules.ts` (beaucoup de petits coins, approximés exprès) |
| Bouches d'aération, porte, feuille isolée au sol                                                                   | rien : à fleur du mur de la coque, ou à plat                                    |
| Murs de la coque (modules du pack)                                                                                 | boîtes de la coque (`shellSolids`)                                              |

## Ce qui utilise les triangles

- **Requêtes sur les solides** : `SolidQuery` (`src/engine/physics/solid-query.ts`) est le point d'entrée
  unique des rayons, segments et distances au plus proche. Il interroge dans un monde
  Havok les boîtes (coque, sol, constructions, purgatoire) et, une fois le monde du
  décor construit, les triangles des meubles (leurs boîtes sont alors ignorées). Le client
  le resynchronise une fois par image et quand la liste change de taille ; `hit` (rayon),
  `segment` (pas d'un projectile), `nearest` (distance au plus proche) et `surfaceBelow`
  (dessus de ce qui se trouve sous un point) en sont les réponses, comparées à l'ancien
  test boîte par boîte dans `src/engine/physics/solid-query.test.mjs`. Un rayon coûte environ 5 µs :
  l'intérêt est de n'avoir qu'un seul moteur, non un gain de vitesse.
- **Rayons du client** : impacts des tirs, exposition aux explosions, recul de la caméra,
  visée de l'hélicoptère, visée de la pose (`placementAim`).
- **Projectiles lourds** : obus, roquettes et missiles avancent par sous-pas de 1/120 s ;
  `stepHeavy` (`src/mechanics/heavy-gun/heavy-sim.system.ts`) demande au monde le premier solide rencontré sur chaque
  sous-pas (`world.solidSegment`, normale comprise pour le ricochet). Une fusée de
  proximité armée lit la distance au solide le plus proche (`world.solidNearest`) et explose
  quand cette distance, entrée dans le rayon de proximité, recommence à croître ; le point
  d'explosion est alors le passage le plus proche de la course (recherche par
  échantillonnage). L'obstruction d'un souffle est le même segment. Ennemis, joueurs,
  véhicules et postes restent des sphères ou des coques.
- **Pose d'équipement** : `supportedPlacement` (`src/mechanics/shop/shop.rules.ts`) interroge `SolidQuery`.
  `supports` cherche, par rayons vers le bas, une surface plane et horizontale sous le
  centre et les quatre coins de l'emprise (normales au-delà de 0,95, écart de hauteur
  d'au plus 2 mm), boîtes puis triangles du décor, la plus haute d'abord ; `clear`
  vérifie le volume libre au-dessus (une boîte Havok de l'emprise) ; `aimPlacement` vise
  une face supérieure d'un meuble. Sur les triangles du décor, les **appareils** (`rugged`)
  se contentent d'une surface inclinée de 60° au plus sous le centre, coins dans le vide permis : on
  pose un appareil sur un clavier ou les pales d'un ventilateur, mais aucun
  équipement ordinaire sur le clavier. Le serveur ne juge pas la pose d'un joueur
  ([confiance](trust-model.md)) ; il utilise le même test, dans son propre `SolidQuery`
  par plan, pour les largages du Castor volant (`airdropSurface`) et l'atterrissage des
  colis (`deliveryLanding`).
- **Débris et chenilles** : les débris d'un avion écrasé (`CrashEffects`) et la suspension
  cosmétique des chenilles (`updateSuspension`) lisent `SolidQuery` ; avions et
  hélicoptères volent dans leur monde Havok (dernier point).
- **Marche** (`stepWalker`) : le **déplaceur de personnage** (`CharacterMover`) déplace une
  capsule dans `WalkerWorld` (`src/engine/physics/walker-world.ts` : sol, boîtes de la coque et des
  constructions, triangles du décor). Il glisse le long des murs, monte les marches
  de 0,15 unité d'acteur et reste collé au sol en descendant ; il garde un mince jeu
  de contact (0,005 unité d'acteur) devant un mur. Gravité, saut et parachute restent
  les règles de `walker-fall.rules.ts` (`src/mechanics/walking/`).
- **Engins Havok** (avions, hélicoptères, char, camion, Castor) :
  `PhysicsWorld.useDecor` copie les triangles dans le monde de l'engin et en retire
  les boîtes des meubles.

## Restent sur les boîtes

- Routes des insectes et navigation au sol (`route-navigation.rules.ts`, `ground-navigation.rules.ts`,
  `ground-creatures.rules.ts`) : [insectes et physique](insects-physics.md).

## Affichage

Le bouton « Volumes » de l'en-tête dessine les triangles de collision en fil de
fer jaune (`MESH_COLLIDER_COLOR`, `src/app/client/debug-tools.ts`), en plus des boîtes cyan
([affichage de la physique](physics-debug.md)).

## Vérifier

- `src/engine/physics/solid-query.test.mjs` : rayons sur les solides du jeu, mêmes
  impacts que les tests boîte par boîte qu'ils remplacent.
- `src/engine/physics/swept-broadphase.test.mjs` : phase large par sphère balayée,
  prudente (faux positifs permis, jamais de faux négatif).
- `src/engine/physics/walker-world.test.mjs` et les tests de physique des engins
  (`src/elements/vehicles/*/*.physics.test.mjs`, `src/mechanics/*/*.physics.test.mjs`) : marche, roulage, murs et chutes.

Le ressenti en vol sur les triangles reste à juger en partie.
