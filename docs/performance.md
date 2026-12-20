# Performances

Mécanismes en place pour tenir des dizaines de joueurs et des milliers
d'ennemis dans un navigateur, et comment les mesurer. Le volume réseau (vue de la salle
en patchs Colyseus, mouvements relayés) et ses dettes connues : voir
[serveur et réseau](networking.md#la-vue-de-la-salle).

## Choix d'architecture

- **Un état de salle commun.** Sans anti-triche ni information secrète
  ([confiance](trust-model.md)), le serveur construit un état identique pour
  tous ; seules les confirmations sont propres à chaque joueur.
- **Calculs délestés vers les clients.** Les trajectoires de nuée sont
  calculées par chaque navigateur depuis l'heure du serveur ; physique, tirs et
  armes lourdes sont simulés par leur propriétaire. Le serveur arbitre argent,
  sièges, achats et vagues.
- **Insectes au sol simulés par le serveur seul.** Leur simulation est à état
  (appâts, repas, rubans, dégâts aux barricades) et dépend du découpage du
  temps : la rejouer chez chaque client produirait des écarts.
- **Backend en JavaScript.** Les coûts mesurés sont algorithmiques ; les règles
  sont partagées entre client et serveur.

## Serveur

- **Contacts véhicule–ennemi.** `contactFrames` (`src/mechanics/vehicle/server/vehicle.system.ts`) réutilise les positions de
  la nuée au plus `CONTACT_FRAME_MS` (50 ms) : un calcul de nuée à 20 Hz au plus
  par salle, alors que la salle avance à 30 Hz. Le segment
  parcouru par chaque véhicule reste balayé exactement à chaque appel. Le cache
  est invalidé par un changement de roster, de révision, de vague, d'ennemis au
  sol ou un recul de l'horloge.
- **Phase large conservatrice.** `sweptSphereMayTouch()` (`src/engine/physics/swept-broadphase.ts`)
  rejette une sphère qui ne touche pas la boîte du segment parcouru, élargie du
  rayon de la cible ; tout vrai contact passe le calcul exact (`segmentSphere`),
  dans le même ordre.
- **Mouvements dans une grande salle.** Chaque mouvement est encodé une fois et les
  mêmes octets partent à tous les autres joueurs ([mouvements](networking.md#mouvements)).
- **Insectes au sol.** La marche (`advanceGroundCrowd`) est le premier coût d'un pas de salle
  en vague. La vue dégagée entre deux points (`clear`, `src/mechanics/ground-walk/ground-navigation.rules.ts`)
  lit une grille de couloirs calculée avec le champ de flux (une case dit si ses quatre voisines
  sont libres) ; la séparation de la foule (`crowdSeparation`) range les voisins dans un tableau
  de cases contiguës et n'appelle la distance exacte que pour ceux qui sont presque à portée.
  Mêmes positions qu'avant, au bit près ; pas de salle de 4,4 ms à 2,3 ms (vague 12,
  4 joueurs, `scripts/measure-server.mjs`), et de 2,3 ms à 1,7 ms à 8 joueurs.
- **File du purgatoire.** Elle grandit de plusieurs centaines d'âmes par vague. La liste des
  marcheurs d'un monde (`walkersOf`) est gardée tant qu'aucun n'arrive ni ne part, les lignes
  de la file ne passent pas par la copie de l'instantané, et la vue n'écrit que les lignes
  changées : à 1 900 âmes, un patch passe de 76 Ko à 0,2 Ko et de 1,1 à 0,5 ms, un pas de
  salle de 0,9 à 0,6 ms.
- **Corps à pied.** `Game.base()` (appelé par les commandes à pied) passe les pilotes tels
  quels à `reconcileBase` (`src/mechanics/base/base.rules.ts`), qui lit leurs états et n'ajoute ou ne retire
  que les marcheurs du pont : plus de sérialisation JSON de chaque état à chaque commande (−26 % de temps par instantané à 50 joueurs et 900 ennemis).

## Client : tirs et collisions

- **Volumes de tir des insectes** : `InsectHitboxes` tient un collider Havok par insecte
  vivant et ne replace que ceux qu'un tir peut toucher : rien sans tir, quelques-uns par
  rafale, puis un rayon de quelques µs quelle que soit la nuée
  ([insectes et physique](insects-physics.md)). Une grille dit à chaque balle quels volumes
  sont sur son trajet : en vol, à la mitrailleuse dans une vague 12, le test des tirs passe de
  1,0 à 0,4 ms par image.
- **Flammes de bouche et explosions** (`CombatEffects`) : un effet terminé ressert au suivant
  avec ses maillages et ses matériaux. Chaque balle créait deux maillages, leurs tampons et un
  matériau (70 tampons GPU par seconde à la mitrailleuse), chaque explosion 32 maillages.
  En vol et en tir, l'image passe de 5,5 à 4,1 ms.
- **Cibles solides** : `solidTarget` / `nearestSolidHit` préparent une fois par
  image, à la demande de `stepProjectiles`, les matrices, maillages solides et
  la boîte monde (agrandie de 30 % pour la pose animée) de chaque véhicule et
  pilote ; une boîte que le segment n'atteint pas évite tout test de triangle.
  `Raycaster` et vecteurs de travail sont partagés.
- **Cadavres d'insectes** : le modèle d'un insecte abattu ressert au suivant de son espèce
  (`corpseModel`, `src/mechanics/swarm/client/enemy.frame.ts`, 80 modèles gardés au plus) et
  son squelette est figé dans sa pose (`CreatureRig.still`) : plus de squelette, de texture d'os
  ni de variante de shader créés à chaque mort, plus de matrices d'os recalculées à chaque image.
  À 25 insectes abattus par seconde, l'image passe de 12,5 à 7,5 ms.
- **Modèles d'insectes** (`src/engine/render/rigged-creature.ts`) : les bornes de la pose de
  repos sont calculées une fois par espèce (les recalculer coûtait 0,5 ms et 200 Ko par
  modèle) ; une copie figée (`createStill`) partage un seul squelette par scène. Au purgatoire,
  1 500 âmes en file occupent 212 Mo de tas au lieu de 703.
- **Textes de l'interface** : le HUD écrit ses textes à chaque image ; assigner `textContent`
  remplace le nœud de texte même pour le même texte, et le navigateur remet l'élément en page
  (21 éléments par image en vague). Tout texte passe par `showText`
  (`src/engine/dom-text.ts`), qui ne touche la page que si le texte change ; la liste des
  joueurs n'est refaite que si une ligne change. Mise en page par image : 0,47 → 0,14 ms.
- **Trajets de la nuée** : `enemyRoute` (`src/mechanics/waves/routes.rules.ts`) garde le trajet
  de chaque insecte au lieu de recomposer sa clé de cache deux fois par insecte et par image.
- **Visée à pied** : le canevas n'est mesuré (`getBoundingClientRect`, une lecture de mise en
  page) que si le curseur est libre.
- **Pré-compilation** : `warmShaders` (`src/app/client/stage.ts`) dessine une fois chaque
  effet (traceurs instanciés, impacts, sang, flash, explosion) avant la fin de
  l'écran de chargement, pour éviter une compilation au premier tir. Il garde aussi quelques
  images des échantillons de ce qui apparaît plus tard : un insecte de chaque espèce dans son
  lot, deux insectes articulés (cadavre, âme), un personnage, l'avion du pilote et le
  purgatoire, sous l'éclairage du bureau puis sous celui du ciel (chaque éclairage a ses
  programmes). S'y ajoutent les mêmes modèles et un avion presque opaques (un modèle qui
  s'efface est dessiné en transparence, autre programme : cadavre, fantôme du joueur mort,
  épave) et un avion portant le nom d'un équipier (plaque non éclairée). La première vague
  gelait une image 154 ms, le premier insecte tué 90 à 160 ms, la première mort ou montée au
  ciel 300 ms ; il reste 40 à 70 ms (création des modèles). Coût : 32 programmes de plus
  compilés au chargement. Un effet nouveau qui a sa propre variante (transparence, instances,
  texture) doit y être ajouté, sinon il se compile à sa première apparition en jeu.
- **Programmes d'ombre gardés** : le programme d'ombre d'un lot d'insectes est fabriqué par
  Babylon à partir de son programme de couleur, et jeté dès que le lot en change. Chaque retour
  du ciel de Saint Pierre vers le bureau (une réapparition) recompilait donc les ombres de tous
  les lots : deux images de 100 à 190 ms. `keptShadowDepth`
  (`src/engine/render/kept-shadow-depth.ts`) les range par programme de couleur et les
  retrouve. Il s'appuie sur des champs privés de Babylon 9 ; s'ils changent, il rend
  l'enveloppe de Babylon telle quelle, et son test le signale.
- **Drapeaux de lumière oubliés** : quand un maillage perd une lumière, Babylon laisse le
  drapeau d'atténuation de cette lumière, qui fait partie du nom du programme : le même
  matériau sous les mêmes lumières était compilé deux fois selon son passé.
  `clearUnusedLightDefines` (`src/engine/render/light-defines.ts`) les éteint.
- **Traceurs instanciés** : sur un rendu GPU, `TracerPool` (`src/mechanics/machine-gun/tracers.view.ts`)
  garde les objets de calcul hors de la scène et recopie, une fois par image,
  les matrices du halo et du cœur dans deux lots par calibre (256 traceurs au
  plus). Le tri des halos avec les autres surfaces transparentes n'est pas celui
  d'un tri objet par objet.

## Nuées

- `src/mechanics/waves/waves.rules.ts` calcule la position des moucherons directement depuis
  identifiant, route et temps (`flockDisplacement`), sans voisinage de groupe ;
  les autres espèces gardent la grille de voisinage.
- Les espèces sont dessinées en lots instanciés (`midge-batch.view.ts`,
  `flyer-batch.ts`, `walker-batch.ts`) avec des proxies logiques légers ; les
  collisions ne dépendent pas du rendu.

## Son des grandes nuées

`swarmAudioGroups()` (`src/mechanics/sound/client/swarm.sound.ts`) regroupe les insectes vivants
par cellule spatiale de 40 m de référence et retient au plus **5 sources HRTF**
selon la proximité et la densité. Le niveau croît de façon logarithmique et
plafonne ; les clés de cellule stables évitent qu'une mort isolée coupe les
autres sons, et une préférence pour les cellules déjà audibles limite les
changements de source. Le regroupement est recalculé 10 fois par seconde (et à
chaque changement de scène), en temps linéaire. Chaque source est une boucle
logique du [gestionnaire de voix](audio.md). Aucun message réseau n'est ajouté.

## Fluidité affichée

- **Horloge des ennemis** : `ServerClock` (`src/engine/net/server-clock.ts`) garde sur 6 s
  l'échantillon au trajet le plus court et s'en rapproche d'au plus 5 % du temps
  écoulé : l'heure ne recule ni ne saute, sauf resynchronisation au-delà de
  500 ms d'écart.
- **Joueurs distants** : `MotionTrack` (`src/engine/net/network.ts`) place chaque
  échantillon à l'heure de capture de l'émetteur (horloge lissée sur 10 s) ; le
  délai d'affichage s'adapte à l'intervalle et au retard des arrivées, entre 60
  et 350 ms. Contrepartie : les autres joueurs sont affichés un peu plus dans le
  passé, régulièrement.
- **Engin piloté** : la physique tourne à pas fixe de 1/120 s ;
  `src/engine/net/render-interpolation.ts` affiche la pose entre les deux derniers pas
  (méthode « Fix Your Timestep ») ; physique, tirs et HUD relisent la pose du pas,
  une téléportation n'est pas interpolée.
- **Caméra de poursuite** : `followMoving` (`src/mechanics/chase-camera/camera-follow.rules.ts`) résout le
  suivi pour une cible qui avance : le retard reste `v/k` quelle que soit la
  durée de l'image.
- **Engins des autres** : `PoseSmoother` (`src/engine/net/pose-smoother.ts`) affiche la cible plus une
  erreur : un saut de source (flux réseau ou état serveur) est absorbé, puis l'erreur décroît
  (τ = 0,2 s) sans recul. La rotation reste suivie par `slerp`.

## Mesurer

Les temps sont des temps CPU dépendant de la machine ; ils ne mesurent ni FPS,
ni GPU, ni WAN.

### Scénarios de mesure

Une optimisation part d'une mesure et se vérifie par la même, avant et après :

- `node scripts/measure-server.mjs` : une salle, `PLAYERS` pilotes (4), la vague `WAVE` (12)
  tirée d'un générateur à graine, `SECONDS` (60) de jeu sur une horloge simulée. Affiche le
  temps d'un pas de salle, le temps et la taille d'un patch, la part d'un cœur, et une
  empreinte de l'état final : la même empreinte avant et après prouve qu'une optimisation n'a
  pas changé le jeu. `--cpu-prof` donne le profil.
- `npx vite build --minify false && node scripts/measure-performance.mjs` : un Chromium joue
  la vague `WAVE` d'une salle en debug pendant `SECONDS` ; affiche le temps du fil principal
  par image, les appels de dessin et les fonctions les plus coûteuses (profil CPU). Les appels
  de dessin n'atteignent pas le rastériseur (WebGL logiciel y passerait toute l'image) : ce
  scénario mesure le JavaScript du jeu et de Babylon, pas le GPU. `KILLS` tue ce nombre
  d'insectes par seconde côté serveur (cadavres, file du purgatoire) ; `SOULS` met ce nombre
  d'âmes dans la file et le joueur au purgatoire ; `PILOT=1` fait voler et tirer le joueur ;
  `TRACE=createBuffer` (ou un autre appel WebGL compté) affiche qui crée ces objets. Les compteurs « GPU
  objects » (tampons, textures, programmes créés et supprimés pendant la mesure) révèlent une
  fuite ou une ressource recréée à chaque image.

- `npx vite build && node scripts/measure-load.mjs` : un Chromium au cache vide ouvre la page
  et rejoint une salle, `ROUNDS` fois ; affiche les octets transférés, le temps jusqu'à
  l'accueil puis jusqu'à la salle, et les appels WebGL du chargement (programmes compilés,
  textures envoyées). `STUB_DRAWS=1` retire la rastérisation (WebGL logiciel), pour comparer
  le reste.

Reste à mesurer sur de vraies machines : le GPU (ombres, anticrénelage 4×) et une longue
partie à plusieurs.

### Tests de non-régression

`src/engine/physics/swept-broadphase.test.mjs` couvre la phase large à `segmentSphere` ;
`src/engine/net/server-clock.test.mjs`, `src/engine/net/motion-smoothing.test.mjs`,
`src/engine/net/render-interpolation.test.mjs` et `src/engine/net/pose-smoother.test.mjs` la
fluidité simulée. Volumes de tir, traceurs, nuées et son se vérifient en jouant. Le
ressenti (pilote et mitrailleur d'un même bombardier, rafales dans une nuée)
reste à confirmer en partie.
