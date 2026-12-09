# Bascule — Babylon.js, Havok, Colyseus

Décision de l'utilisateur : le jeu passe tout entier sur **Babylon.js** pour le rendu,
**Havok** pour la physique (client et serveur) et **Colyseus** pour les salles et le transport
des messages, en UDP. **bitecs** reste le modèle ECS ([ECS](../ecs.md)). Motifs : performances,
outils et écosystème, moins de code maison. La bascule absorbe le chantier
[refactoring](refactoring.md) : chaque fichier réécrit prend directement la forme cible
(mécanique, composants, systèmes), les mécaniques restantes (armes, constructeur, point de
ravitaillement, file du purgatoire) comprises.

## Décisions

- **Une seule fusion à la fin** : tout se fait sur une branche, poussée souvent ; une seule PR
  quand le jeu entier tourne sur la nouvelle base. Pendant ce temps, `main` reste déployé tel
  quel.
- **Rendu : le même qu'aujourd'hui.** Couleurs, lumières et effets sont reproduits, comparés
  par captures avant/après ; aucune décision visuelle nouvelle.
- **Physique : Havok** (`@babylonjs/havok`), sous Node pour le serveur et dans le navigateur.
  Rapier disparaît ; les engins à roues roulent sur un véhicule à rayons écrit pour le jeu,
  Havok n'en fournissant pas.
- **Réseau : Colyseus complet** (salles, matchmaking, reconnexion, état synchronisé
  `@colyseus/schema`). Le monde bitecs reste la **seule vérité** côté serveur : le jeu n'écrit
  que dans ses colonnes ; un seul système recopie à chaque pas ce qui part vers les joueurs
  dans le Schema de la salle, qui n'est qu'une vitrine réseau et remplace l'ancien format
  binaire. La vue reste fiable : WebTransport jette entier un datagramme trop gros, et un patch
  de plusieurs pilotes dépasse vite les 1 200 octets d'un datagramme. Le mouvement d'un joueur
  part donc à part, relayé tel quel aux autres, un datagramme par mouvement.
- **Transport : WebTransport** (HTTP/3 sur UDP, `@colyseus/h3-transport`), repli WebSocket
  pour un navigateur qui ne l'a pas. Le code WebRTC maison (`node-datachannel`, signalisation,
  plage de ports) disparaît.
- **Certificat : Let's Encrypt.** WebTransport exige un certificat sur le serveur Node même,
  Traefik ne le relayant pas : le conteneur lit le certificat et la clé dans deux fichiers
  montés, et écoute en UDP sur un port dédié (4433, le 443 UDP pouvant servir à HTTP/3 chez
  Traefik). En local et dans les tests, le serveur fabrique un certificat de quelques jours
  et donne son empreinte au navigateur.
- **bitecs** : la couche `src/engine/ecs/ecs.ts` reste, réduite à ce que bitecs n'offre pas
  (ordre des systèmes par phase, composants objets `Refs`).

## Ordre

1. Décisions écrites (cette note, AGENTS.md).
2. Colyseus : salles, Schema en vitrine, WebTransport et repli WebSocket ; l'ancien transport
   supprimé.
3. Havok à la place de Rapier, client et serveur ; conduite et vol re-réglés.
4. Babylon à la place de Three.js, au même rendu.
5. `npm run check`, `npm run e2e`, `Docker build` verts ; doc à jour ; une PR.

## État

- Branche : `ccr-bdb3f54d-6shbr6`, partie de `main` à `abb96f08`.
- Fait : étapes 1 et 2 (Colyseus, WebTransport et repli WebSocket, [réseau](../networking.md)) ;
  étape 3 (Havok derrière la façade `RigidWorld`, [physique](../physics-engine.md)) : tous les
  tests passent.
- Écarts de l'étape 3 à juger en jeu : le camion DCA tourne environ 7 % moins vite à pleine
  direction qu'avant (le test demande un lacet de 0,25 rad/s au lieu de 0,3) ; un choc d'avion
  donne environ 5 % de moins (`PLANE_CRASH_IMPACT` passe de 16 à 15) ; la tolérance de ligne
  droite du Castor est de 0,1 m.
- Étape 4 en cours, dans cet ordre :
  1. hors rendu (règles, physique, serveur, tests) : plus de Three.js ; les solides sont des
     enregistrements `{ min, max }` (`oriented-collider.ts`), les calculs prennent les vecteurs,
     quaternions et matrices de Babylon (`@babylonjs/core/Maths`) ;
  2. socle du rendu (`src/engine/render/`) : moteur WebGPU ou WebGL 2 de Babylon, scène en repère
     main droite (`useRightHandedSystem`, les coordonnées et quaternions du jeu ne changent
     pas), tone mapping ACES et exposition 1,1, brouillard, ombres, primitives, modèles Meshy
     et squelettes, matériaux écrits en TSL réécrits en `ShaderMaterial` ;
  3. chaque vue, guidée par `npm run typecheck` ; plus de module `THREE` passé en paramètre ;
  4. captures avant/après (salon, bureau, vague) en WebGL 2 logiciel, doc, `three` retiré.
