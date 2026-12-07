# Combat, PV et sièges

Règles serveur des dégâts déclarés, des vies et des échanges de poste. Les clients
gardent l’autorité sur leurs mouvements et sur les impacts qu’ils déclarent ; le serveur
Node applique les règles partagées en RAM ([confiance](trust-model.md)).

## Dégâts

- PV des espèces : [bestiaire](enemy-bestiary.md) (`ENEMY_TYPES`, `src/mechanics/waves/waves.rules.ts`). Un
  joueur a 100 PV ; les PV d’un véhicule (`vehicleMaxHP`, 100 par défaut) sont
  indépendants des PV personnels et détruire le véhicule tue ses occupants.
- Dégâts par projectile : `PROJECTILES` (`src/mechanics/projectile/projectiles.rules.ts`) ; la famille `mg`
  (chasseurs, hélicoptère, MG supérieure du char) inflige 75, valeur par défaut d’un
  impact déclaré sans montant. Personne n’a d’arme à pied : le serveur ignore un impact
  (`hit`, `friendly-hit`) déclaré par un joueur à pied, sauf les balles de la DCA haute
  cadence tenue depuis son poste.
- Obus de flak (`src/mechanics/heavy-gun/blast.rules.ts`) : au contact direct, 200 dégâts à sa seule cible puis il
  disparaît (`shellImpact`) ; sinon sa fusée programmée explose, 80 dégâts au centre,
  décroissance linéaire jusqu’à 20 au bord inclus, zéro au-delà (`blastDamage`). Les
  obstacles masquent le souffle ; un projectile supprimé ne déclenche aucun second
  impact.
- Projectiles, balistique et effets : [projectiles](projectiles.md).

## Vies et idempotence

Chaque impact est appliqué une fois grâce à une clé (`once`) qui inclut tireur, cible,
tir et **incarnation** de la cible. Une mort (`kill`) n’est acceptée que pour
l’incarnation courante, puis l’incrémente : un retry ne peut pas tuer ni réinitialiser
la vie suivante. Les snapshots exposent PV et incarnation de chaque joueur.

Mourir mène au purgatoire ([la mort, un passage](purgatory-sky.md#la-mort-un-passage)) ;
y mourir renvoie l’âme à la fin de la file. Dans le ciel de Saint Pierre, les tirs
touchent âmes d’insectes, Saint Pierre et le vigile (`purgatory-hit`) : voir
[tirer dans le ciel](purgatory-sky.md#tirer-dans-le-ciel). Une âme d’insecte est libérée
une seule fois, par le service ou par un tir, et rapporte la puissance de son espèce
([économie](economy.md#revenus)). Dégâts de chute : [physique au sol](physics-engine.md) ; retour au lit :
[gameplay](gameplay.md#mort-et-purgatoire).

## Échanges de poste

Un occupant peut demander un autre poste de son appareil (`seat-request`) ; la demande
mémorise demandeur, destinataire éventuel, les deux postes et l’état (`signing`,
`offered`, `completed`, `cancelled`). Le demandeur signe, puis l’occupant du poste visé
s’il y en a un (`seat-sign`) ; `seat-reject` annule. Le transfert revérifie que les
postes d’origine sont toujours tenus par les mêmes joueurs avant de réattribuer les
sièges. Une demande est annulée après deux minutes, ou dès qu’un des joueurs meurt ou
quitte son poste. Un joueur n’a qu’une demande en cours.

## Vérifier

- `src/app/server/ram-game.test.mjs` : échanges de poste côté serveur.
- `src/app/server/heavy-impact.test.mjs`, `src/mechanics/heavy-gun/client/explosion.view.test.mjs` : impacts
  des armes lourdes et souffle des explosions.
- `src/mechanics/paperwork/client/seat-contracts.test.mjs` : variantes de documents (et séquence sonore des
  gains, voir [économie](economy.md#revenus)).

Le ressenti du tir reste à confirmer sur des appareils réels.
