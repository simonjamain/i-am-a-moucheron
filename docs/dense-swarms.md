# Nuées : composition et mouvement

Comment une vague devient un roster d'ennemis et comment ces ennemis se déplacent.
Les espèces sont décrites dans [le bestiaire](enemy-bestiary.md), le budget et la
montée en difficulté dans [progression](progression.md) et
[puissance des ennemis](progression.md#unité-commune).

## Composition d'une vague

Le roster est tiré par `prepareRoster()` (`src/mechanics/waves/server/wave-preparation.rules.ts`) en meutes
(`PACKS`) : règles de tirage, tailles, colosse et calendrier dans
[progression](progression.md#composition). Les volants attendent 2 s à leur entrée, les
terrestres 0,4 s, et les membres d'une meute sortent l'un après l'autre (`memberGap`).
Le réglage de population de la salle (`scaleRoster`, `src/common/balance.ts`) agrandit ou
réduit l'effectif en le répartissant sur toute la composition.

`wavePlan()` (`src/mechanics/waves/waves.rules.ts`) est un générateur déterministe de repli, utilisé quand
aucun roster n'a encore été reçu ; il multiplie chaque tirage d'une espèce en essaim par la
taille d'essaim de sa recette (`crowd.swarm`, 5 pour le moucheron). `debugSwarmRoster()` construit des nuées exactes pour les
tests.

## Trajets

Les trajets (`src/mechanics/waves/routes.rules.ts`) partent des aérations périphériques
(voir [lisibilité](enemy-bestiary.md#lisibilité-et-retours-visuels)) et sont
paramétrés par longueur d'arc, partagés par le client et le serveur, y compris
l'échéance d'arrivée à la poubelle. Les volants font des détours en altitude avant la
descente finale. La route nominale des terrestres suit une grille A\* simplifiée par
visibilité (`src/mechanics/waves/route-navigation.rules.ts`), générée depuis les colliders du bureau, avec une
marge de 25 mm (18 mm pour les volants) ; les aérations ne bloquent pas leur propre
sortie. En jeu, le serveur guide chaque terrestre sur un champ de flux qui tient compte
des barricades : voir [navigation terrestre](gameplay.md#navigation-terrestre).

## Mouvement des volants

`swarmFrame()` (`src/mechanics/waves/waves.rules.ts`) calcule les positions directement depuis le temps de
jeu absolu, sans historique d'images : tous les clients, y compris ceux qui arrivent
en retard, voient la même nuée sans serveur temps réel dédié.

- **Moucherons** (et bébés araignées) : décalage procédural autour de la route, tiré de
  l'identifiant et de `routeSeed` (`flockDisplacement`), avec une petite oscillation
  temporelle et une enveloppe qui s'annule à l'entrée et à l'arrivée. L'étendue dépend
  de la taille du groupe (`swarmSpread`, bornée à 20 fois le rayon de base en vol,
  8 au sol), pas l'agitation individuelle. Aucun moucheron ne dépend de ses voisins :
  en supprimer un ne déplace aucun survivant.
- **Moustiques** : esquives erratiques locales, sans dominer la vitesse de progression.
- **Autres espèces** : pilotage de groupe borné inspiré des
  [Boids de Craig Reynolds](https://www.red3d.com/cwr/boids/) (séparation, cohésion,
  alignement) entre voisins à moins de 24 m de référence, trouvés par une grille
  spatiale et sommés dans l'ordre des identifiants (résultat identique sur tous les
  clients). La correction est plafonnée et s'éteint aux extrémités du trajet.
- **Terrestres** : le serveur simule leur position (une entité par insecte, `src/mechanics/ground-walk/server/ground-walk.entities.ts`, et la foule de
  `src/mechanics/ground-walk/ground-crowd.rules.ts`) ; `swarmFrame()` reprend cette pose autoritaire. Sans pose, le repli place les membres d'une meute en files côte à côte
  (`walker.lanes` de leur recette). Affichage côté client :
  [bestiaire](enemy-bestiary.md#mouvement-des-terrestres-côté-client).

## Réseau et rendu

Le roster complet part sur le canal fiable au premier instantané, après un
changement de vague ou une révision (`rosterRevision`, naissances, ennemis de debug) ;
les états poussés intermédiaires l'omettent et le client garde le précédent. Morts et dégâts
sont transmis normalement. Les volants n'envoient aucune position : chaque client les
recalcule.

Tous les moucherons vivants sont dessinés en un seul appel par `MidgeBatch`
(`src/elements/creatures/midge/client/midge-batch.view.ts`) ; chaque ennemi garde un objet léger hors scène (identifiant,
position, PV, effets). Les tirs légers testent la sphère du moucheron par intersection
rayon–sphère dans Rapier (`InsectHitboxes`, `src/mechanics/insect-hits/insect-hitboxes.rules.ts`) ; les armes lourdes utilisent le
même rayon après une boîte englobante balayée. Mesures de charge :
[performances](performance.md).

## Vérifier

- `src/mechanics/waves/server/wave-preparation.rules.test.mjs` : meutes, budget, colosse, départs.
- `src/engine/net/room-view.test.mjs` : roster qui ne fait que s'allonger, remplacé à la vague suivante.
- `src/mechanics/ground-walk/server/ground-walk.entities.test.mjs` : insectes au sol du serveur, marche vers la
  poubelle.

Taille du premier snapshot, rendu GPU et réseau à plusieurs joueurs restent à mesurer en
partie réelle.
