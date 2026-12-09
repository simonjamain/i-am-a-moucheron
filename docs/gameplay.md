# Gameplay

Vue d’ensemble des règles et du parcours joueur. Chaque section renvoie à la
référence détaillée de son sujet ; les touches sont dans [commandes](controls.md).
Valeurs par défaut de la room : `src/common/balance.ts` ; catalogue et prix : offre `shop` de chaque recette, réunies par `src/catalog/shop.ts`.

## Principe

Jeu coopératif à la troisième personne : les joueurs d’une room défendent la
poubelle d’un bureau contre des vagues d’insectes, à pied, en avion, en hélicoptère,
en char ou depuis des installations. La partie vit en mémoire du serveur Node et
disparaît à son redémarrage. Les mouvements sont simulés par chaque client et
relayés en WebTransport sur UDP (repli WebSocket) ; signatures, achats et impacts passent
par un canal fiable. Voir [réseau et corps partagés](walking-network.md),
[serveur et réseau](networking.md) et [confiance envers les clients](trust-model.md).

Le décor est en mètres réels ; personnages, véhicules et distances de référence
sont multipliés par le ratio de carte (3/1000 au bureau : un personnage de 1,80 m
mesure 5,4 mm). Durées et vitesses angulaires ne sont pas mises à l’échelle. Voir
[unités et flotte](scale-fleet-weapons.md).

## Accueil et noms

L’accueil montre le titre **I am a moucheron**, les champs pseudo et code de room,
un sélecteur de **personnage** (huit modèles de `src/mechanics/appearance/appearance.rules.ts`,
mémorisés dans le navigateur et visibles par tous) et « Rejoindre la base ». Le
numéro de version, en haut à gauche, ouvre les [Nouveautés](changelog.md). Le
lien d’invitation est l’adresse avec `?room=`. Le [plan du bureau](office-layouts.md)
est choisi à la création de la room. Le son démarre à la première interaction.

Noms affichés en jeu (recettes de `src/elements/vehicles/`, `src/elements/defenses/`, `src/elements/equipment/`) :
**Chasseur biplan**, **Bombardier biplan**, **Chasseur léger**, **Bombardier moyen**,
**Stuka d’attaque au sol**, **Spitfire**, **Hélicoptère d’attaque au sol**, **Castor
volant**, **Char moyen**, **Castor**, **Anti-air mobile**, **Flak léger**, **DCA haute
cadence**, **Flak lourd**, **Canon anti-matériel**, **Tourelle auto** (et sa variante
Gatling). Les sigles internes du code (M1, B3, H2, T3…) ne s’affichent
pas en jeu.

## Parcours du joueur

1. **Arrivée à pied** près de la corbeille, sans arme, au bureau comme au
   purgatoire : marcher, sauter, ouvrir le parachute en chute
   ([corps partagés](walking-network.md), [chute](walking-network.md#saut-chute-et-parachute)).
2. **Monter dans un engin** : viser le poste (cockpit, trappe, tourelle) ou
   l’installation (DCA fixe, canon, lit), entouré de bleu signal s’il est libre,
   puis cliquer pour ouvrir son dossier de deux documents à signer
   ([viser le poste](ui-guidelines.md), [contrats](logistics-contracts.md)). La
   signature part au relâchement d’un trait valide ; le serveur attribue le siège.
   On peut monter dans un véhicule en mouvement s’il reste à portée.
3. **Changer de poste** à bord : touches 1–7 ou panneau des postes, par contrat
   (place libre) ou échange signé par les deux occupants
   ([échanges de poste](combat-worlds.md#échanges-de-poste)).
4. **Sortir** (F) : à l’arrêt au sol, le joueur apparaît à la portière, contre la
   coque à hauteur de son siège (`vehicleEntry`, `EXIT_LIFT`, `src/mechanics/seating/vehicle-doors.rules.ts`) ; si la
   place est prise (objet du décor, bord du bureau), sur l’emplacement libre le plus
   proche hors de la coque (`exitSpot`, `src/mechanics/seating/exit-spot.rules.ts`). En mouvement ou en vol, à
   la position de l’engin avec sa vitesse, en chute libre. Un engin quitté par son
   pilote passe au serveur, gaz coupés et freins serrés, jusqu’au repos (`src/mechanics/vehicle/server/parked-vehicles.system.ts`) : aucun pilote automatique.
5. **Acheter et poser** depuis l’atelier (P) ; emprunter au banquier (N).
6. **Mourir** : passage au purgatoire, file de Saint Pierre, trois papiers, puis
   retour au départ ou au lit choisi.

## Vagues

Avant chaque vague, le serveur annonce entrées, horaires et puissance des groupes.
La fenêtre **Vague** (bandeau ou Tab) montre la frise des arrivées (repères **S** sol
et **A** air), la piste de phéromones du trajet terrestre et les nuages colorés des
couloirs aériens (`src/mechanics/ground-walk/pheromone-trail.view.ts`) ; **Lancer la vague maintenant** est
ouvert à tous pendant la préparation. Budget en puissance, composition et calendrier :
[progression](progression.md). La poubelle a 20 PV : chaque ennemi qui l’atteint
ajoute sa puissance à l’infestation et la partie est perdue à 20. Espèces :
[bestiaire](enemy-bestiary.md) et [visibilité](enemy-bestiary.md#lisibilité-et-retours-visuels).

Les volants partent de quatre aérations par deux couloirs à altitudes différentes,
sous le plafond de nuages du bureau (`src/mechanics/waves/routes.rules.ts`). Les terrestres sortent de
trous et marchent vers la poubelle (voir [navigation terrestre](#navigation-terrestre)).

## Engins

Le chasseur biplan, le bombardier biplan (pilote et mitrailleur dorsal) et le char
moyen sont gratuits : chaque type garde un exemplaire de réserve prêt et un
successeur apparaît dès que la réserve est utilisée ou détruite. Les autres engins
s’achètent et leur destruction est définitive. Sièges exclusifs. Prix :
[revenus et prix](progression.md#revenus-et-prix) ; munitions :
[réserves](logistics-contracts.md#réserves-des-appareils).

| Engin                        | Particularités                                         |
| ---------------------------- | ------------------------------------------------------ |
| Chasseur / bombardier biplan | exemplaires supplémentaires ; 30 bombes au bombardier  |
| Char moyen                   | pilote/MG avant, canon HE/AP + coaxiale, MG supérieure |
| Chasseur léger               | monoplace, deux MG de nez                              |
| Bombardier moyen             | pilote et trois mitrailleurs, 50 bombes                |
| Castor                       | camion monoplace, MG, soutien 50 cm, construction      |
| Anti-air mobile              | conducteur et canon à fusée de proximité               |
| Stuka d’attaque au sol       | 6 bombes, sirène de piqué                              |
| Castor volant                | pilote et trois passagers, largages, soutien 50 cm     |
| Hélicoptère d’attaque au sol | pilote (roquettes) et copilote (MG, missile guidé)     |
| Spitfire                     | six MG, 1 000 balles, vitesse +75 %, rotation +45 %    |

Les avions ont cinq minutes de carburant à plein gaz (`FUEL_SECONDS`) et des
munitions limitées ; ils roulent, décollent quand la portance l'emporte
et se posent si vitesse, descente et attitude le permettent. Détails :
[pilotage et véhicules](scale-fleet-weapons.md), [hélicoptère et DCA mobile](support-vehicles.md),
[commandes du H2](support-vehicles.md#h2--pilotage), [biplans](models.md),
[physique au sol](physics-engine.md), [physique de l’avion](plane-physics.md).

## Achats et pose

L’atelier (P) range ses cartes en trois colonnes, Aéronefs, Véhicules au sol et
Installations, du moins cher au plus cher (`src/mechanics/shop/shop-catalog.rules.ts`, d'après la
catégorie de chaque article : engin au sol, aéronef ou installation). Chaque carte affiche une vignette rendue
depuis le vrai modèle (`src/catalog/client/shop-thumbs.ts`), le nom et le prix. Un clic ouvre le
bon de commande ; signé, il est payé par la caisse commune puis ouvre l’aperçu de
pose. Prix et paliers : [revenus et prix](progression.md#revenus-et-prix) ; règles des
bons, remboursements et pose : [économie](economy.md).

L’aperçu montre le vrai modèle transparent, rouge si la pose est refusée ; seul le
navigateur juge support, hauteur libre, proximité et chevauchements, le serveur
fait confiance au joueur ([confiance](trust-model.md)). Une visée
hors de portée place l’aperçu à 97 % de la portée sur la première surface sous la
caméra (`reachClampedPlacement`, `src/mechanics/builder/placement-aim.rules.ts` ;
`PLACEMENT_PREVIEW_FRACTION`) : un clic pose ce que l’aperçu montre. Les véhicules
font face au personnage. Un achat commandé depuis un appareil descend dans un
[colis parachuté](logistics-contracts.md#colis-parachutés).

## Service, radar et stations

Les stations de ravitaillement, le Castor et le Castor volant servent tout ce qui
est dans leur sphère de 50 cm (`SERVICE_RADIUS`), même en mouvement ou en vol :
PV (10 % par seconde), carburant, munitions, DCA fixes, tourelles, canons et murs
LEGO, payés par la caisse commune ([service payant](economy.md#service-payant)). La
station « Ravitaillement Alpha » est offerte au départ ; son service reste payant.
Sans radar, la carte ne montre aucun ennemi ; chaque radar révèle un cylindre de
2 m de rayon ([radar](logistics-contracts.md#radar)).

## Combat

Les projectiles subissent gravité et traînée ; le tir allié blesse. Les joueurs
ont 100 PV, restaurés à chaque retour. Un insecte touché projette une gerbe de
gouttes rouges (`src/mechanics/insect-hits/blood-effects.view.ts`, 240 particules au plus), tué il tombe et
s’estompe. Un avion endommagé fume dès 15 % de dégâts (`src/mechanics/durability/engine-smoke.view.ts`) sans
perdre en pilotage. Une coque qui percute un insecte perd 5 % des PV restants de
celui-ci, une fois par contact (`src/mechanics/supply-point/vehicle-care.rules.ts`). Voir
[combat et mondes](combat-worlds.md), [armement](scale-fleet-weapons.md),
[projectiles](projectiles.md) et [collisions](collisions.md).

## Argent et banque

Aucune prime de vague : un insecte abattu au bureau ne rapporte rien ; son âme,
acceptée par Saint Pierre ou tuée au purgatoire, rapporte une fois sa puissance en
dollars communs, avec une sonnerie chez tous les joueurs ([revenus](economy.md#revenus)).
Tuer un joueur ne rapporte jamais. Le banquier (N, ou bouton) prête à la caisse
commune contre des échéances de fin de vague ([banque](bank.md)). La remise à zéro
efface monnaie, prêts, installations, véhicules et vagues ; aucune progression ne
survit à une partie.

## Mort et purgatoire

Mourir lance un passage automatique : le fantôme monte, fondu au noir, puis l’âme
apparaît dans le ciel de Saint Pierre ([ciel du purgatoire](purgatory-sky.md)). Le
service au guichet suit la file physique des âmes, joueurs et insectes ; un
**coupe-file** payé au vigile (numéro de la vague en dollars) ouvre la file VIP
([file du purgatoire](purgatory-queue.md), [décor](purgatory-scene.md)). Les trois
papiers signés renvoient au départ, ou au lit dont on a signé le contrat personnel
en le visant ; un lit absent ou impraticable renvoie au départ. Dans le ciel, ni
banque, ni atelier, ni construction.

## Défenses terrestres

À pied au sol du bureau ou au volant du Castor, maintenir **G** (ou le clic molette)
ouvre la roue de construction (`src/mechanics/builder/client/build-tool.ui.ts`) : barricade, sucre,
ruban, réparer, enlever, tourelle auto, canon anti-matériel. L’aperçu suit le point
visé par la caméra ; une paroi ou un point hors de portée refuse la pose. Prix :
[constructions](economy.md#constructions-au-tronçon).

| Construction        | Règle                                                                                                                |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Barricade (LEGO)    | deux rangées de briques, sections réparables (`src/elements/defenses/barricade/barricade.rules.ts`) ; pas de largage |
| Ruban               | colle les terrestres                                                                                                 |
| Sucre               | détourne les terrestres entrés dans son rayon                                                                        |
| Tourelle auto       | depuis un Castor ; 180 balles, tir serveur ; améliorable en [Gatling](gatling-turret.md)                             |
| Canon anti-matériel | depuis un Castor ; poste signé, 50 obus, élévation −5° à +40° (`src/elements/defenses/antitank/howitzer.rules.ts`)   |
| Réparer / enlever   | sur la construction visée : remise à neuf complète, ou retrait                                                       |

R tourne de 45° le sucre, la tourelle ou le canon avant la pose, sauf au Castor volant,
dont les largages suivent le cap.

Barricade et ruban se posent en deux clics (début, puis fin) ; au Castor, un clic
démarre la dépose continue derrière le camion et un second l’arrête, la section
commencée étant facturée au prorata. Le serveur revalide proximité, caisse et
limites avant paiement (`groundCommand`, `src/mechanics/buildable/ground-defense.rules.ts`). Les murs LEGO
endommagés sont aussi réparés dans les zones de service. Les défenses sont partagées
par room. Une construction posée sur un
meuble garde sa hauteur et tire depuis là, mais ne gêne pas les insectes au sol.
Tourelles et canons se rechargent seulement aux zones de service, contre paiement.

### Navigation terrestre

Le serveur simule chaque insecte terrestre. Une grille de 5 cm (`GROUND_CELL`,
`buildGroundFlow` dans `src/mechanics/ground-walk/ground-navigation.rules.ts`) bloque mobilier au sol et
barricades ; elle est reconstruite à chaque changement de `navigationRevision`.
L’insecte vise le point le plus lointain encore visible en ligne droite sur la
descente du champ ; `smoothRoute` enchaîne les mêmes points pour la piste de la
fenêtre de vague, et la route nominale (`enemyRoute`, `src/mechanics/waves/routes.rules.ts`) en déduit
la durée du trajet. Un brouillon de barricade montre le détour ; sans chemin,
l’aperçu affiche « Passage fermé » et cafards, araignées et rats attaquent la
barricade la plus proche.

`src/mechanics/ground-walk/ground-crowd.rules.ts` sépare les individus par sous-pas de 50 ms au plus : espace
personnel souple proportionnel à la taille, ralentissement derrière un voisin,
contournement, sans pousser à travers mobilier ou défenses ; la vitesse reste
celle du [bestiaire](enemy-bestiary.md). Sucre et ruban gardent leurs pauses.

## Castor et Castor volant

**Castor** : camion à six roues sur [physique Rapier](physics-engine.md), MG légère,
soutien 50 cm. **V** bascule la vue de dessus (`src/mechanics/builder/client/top-view.view.ts`) : nord en
haut, viseur au sol à la souris pour construire et tirer, molette pour la hauteur.
Les roues suivent la vitesse du sol de leur côté (`src/mechanics/wheels/wheel-kinematics.rules.ts`). Modèle :
[flotte Meshy](models.md#castor-volant), briques : [pipeline d’assets](asset-pipeline.md).

**Castor volant** : hélicoptère logistique à rotors en tandem, sans arme, 200 PV,
pilotage de l’hélicoptère d’attaque ([physique](heli-physics.md)). Tous les occupants
ouvrent la roue et **larguent** sucre, ruban (10 cm), tourelle ou canon, à la verticale
de l’appareil et selon son cap (offre `airdrop` de leur recette,
`src/mechanics/delivery/airdrop.rules.ts`) ; l’objet tombe à 1/3 m/s et se construit sur la première surface
rencontrée, prix remboursé si la place a été prise. **V** donne à chaque occupant la
vue verticale du point de largage.

## Mode debug

Le bouton **Debug : OFF / ON** est commun à la room : argent illimité, aucun dégât
de chute, défaite impossible, volumes visibles, ennemis à poser depuis l’atelier
pendant une vague. Le désactiver remet la partie à zéro ([mode debug](laboratory.md)).

## Présentation

Modèles Three.js procéduraux et [modèles Meshy](asset-pipeline.md) embarqués ; sons
synthétisés et spatialisés ([audio](audio.md)). HUD : une barre en haut (vague,
ennemis, infestation, argent, atelier, banquier, connexion, Pilotage, Debug), les
informations de poste près du viseur et l’aide contextuelle en bas à gauche
([règles d’interface](ui-guidelines.md), [aide contextuelle](controls.md#aide-contextuelle)).

## Vérifier

Chaque page de domaine liste ses tests (`*.test.mjs`, à côté du module ; `npm test` les
lance tous). Le ressenti (pilotage, lisibilité, confort de pose) demande une vraie partie WebGL/UDP.
