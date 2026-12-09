# Éclairage et ombres du bureau

Lumières, ombres portées et préréglages d'ombre de la salle de jeu. Code :
`src/world/office/office-lights.view.ts` (appelé par `src/world/office/office.view.ts`), `src/engine/render/shadow-settings.ts` ;
la lumière est continue, sans paliers.

## Deux éclairages selon le plan

- **Soleil oblique** (plans sans lampes) : ciel hémisphérique et soleil incliné
  (`LAMP_LOOK.legacySky`, `legacySun`), carte d'ombre 2048² ; tout le décor et les objets
  mobiles projettent.
- **Lampes** (plan `diagonale` seulement) : deux **ventilateurs de plafond lumineux**
  (modèle `Ceiling_Fan` du [Cartoon Office Pack](office-layouts.md#décor--le-cartoon-office-pack))
  et un ciel atténué ; le soleil devient presque vertical et ne porte plus que les objets
  mobiles, dont l'ombre tombe sous eux et aide à juger l'altitude à l'atterrissage.

Les lampes de bureau (`Desk_Lamp`) s'allument dans tous les plans.

| Source               | Réglage (`LAMP_LOOK`)                                                                                      | Ombre                                     |
| -------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Ventilateur          | cône `#ffcf8f`, intensité 20, demi-angle 1,15 rad, pénombre 0,95, depuis le globe (0,45 m sous l'accroche) | carte 1024², **calculée une fois**        |
| Globe du ventilateur | verre de l'atlas émissif dans la couleur du cône (`GLOWING`, `src/world/office/office-pack.view.ts`)       | —                                         |
| Lampe de bureau      | point `#ffc27a`, 0,8, sous l'abat-jour                                                                     | aucune                                    |
| Ciel (hémisphère)    | `#f3efe2` / `#6b6a5a`, 0,75 / π                                                                            | —                                         |
| Soleil               | `#e6ecfb`, 1,6, presque vertical                                                                           | carte 2048², **objets mobiles seulement** |

## Ventilateurs suspendus

- Chaque ventilateur pend à une tige qui monte dans les nuages (`ROD` = 1,2 m,
  `src/world/office/office-props.rules.ts`) depuis `FAN_TOP` = 2,34 m (`src/world/office/office-layouts.rules.ts`) : pales entre 1,99
  et 2,04 m, sous la couche de nuages (2,2125 m). Ce sont des **obstacles de pilotage**.
- Collisions : tige, moyeu et disque balayé par les pales (rayon 0,75 m, approché par un
  carré et une croix), valable aussi pour un ventilateur qui tournerait.
- Emplacements (−0,7 ; 1,1) et (−0,85 ; −0,95), hors des trajectoires des ennemis : le
  test exige au moins 15 cm entre chaque collider et chaque trajectoire.

## Ombres des lampes calculées une fois

`createOffice` donne à chaque cône une carte d'ombre qui ne dessine que les objets de la
pièce et ne se calcule qu'une fois (`REFRESHRATE_RENDER_ONCE`), à la première image où toute
la pièce est prête ; les objets de la pièce cessent ensuite de projeter dans la carte du soleil
(`stopCasting`). Après l'ouverture, le coût restant est la lecture des deux cartes à chaque
image.

## Préréglages d'ombre

`SHADOW_PRESETS` (`src/engine/render/shadow-settings.ts`) fixe le filtrage de la carte du soleil et
les intensités du ciel et du soleil ; `applyShadowPreset` est appelé par
`src/world/office/office-lights.view.ts`, avec `landing` par défaut :

| Préréglage | Filtrage |    Ciel | Soleil |
| ---------- | -------- | ------: | -----: |
| `landing`  | PCF      | 1,5 / π |      4 |
| `baseline` | PCF      | 2,5 / π |      3 |

`landing` donne des ombres sombres et
contrastées sous les appareils, aux bords légèrement adoucis. Le plan à lampes remplace
ensuite ciel et soleil par ceux de `LAMP_LOOK`.

## Vérifier

Aucun test automatique : rendu et coût réels se jugent sur un GPU : SwiftShader exagère la lecture des cartes
d'ombre des cônes.

## Limites

- Les ventilateurs ne tournent pas ; le flux d'air sur les insectes et les plateformes
  lumineuses restent des idées.
- Un objet construit en partie (fortification…) n'entre pas dans les ombres des cônes :
  il n'a que l'ombre du soleil, comme les objets mobiles.
- Seul `diagonale` a des ventilateurs ; les cinq autres plans gardent le soleil oblique.

## Brouillard spatial et plafond

Le brouillard de distance blanc est léger (`OFFICE_DISTANCE_FOG` = 0,018,
`src/world/office/office-fog.rules.ts`, dessiné par `src/world/client/world-fog.view.ts`). La couche de nuages
commence à **2,2125 m** (`OFFICE_FOG_START`) et s'épaissit jusqu'au haut des murs,
**2,7 m** (`OFFICE_CLOUD_TOP`, hauteur des murs du pack de bureau) ; au-delà de
**3,95 m** (`SKY_FLOOR`, `src/mechanics/base/sky-passage.rules.ts`), on entre dans le
[ciel du purgatoire](purgatory-sky.md). La densité
croît avec la hauteur et les matériaux calculent l'épaisseur traversée par chaque
rayon : regarder vers le haut depuis le sol révèle la couche. Un voile blanc
d'écran (`#altitudeFog`, `passageWhiteness`) suit la hauteur de la caméra : jusqu'à
65 % d'opacité entre le début de la couche et le haut des murs (`officeFogOpacity`),
puis blanc complet à l'approche de `SKY_FLOOR` ; le HUD reste devant. La pièce est fermée par quatre murs du pack ; au-dessus d'eux, le fond
de scène a la couleur du brouillard (`OFFICE_HAZE`, blanc), sans enveloppe colorée
autour de la pièce. Le ciel du purgatoire a son propre style du même brouillard (`setFogStyle`), linéaire, sans voile d'altitude.
C'est un rendu : il se vérifie en jeu, sans test automatique.
