# Refactoring — une base propre pour la performance

Le concept du jeu est validé par des parties régulières. Ce qui le gâche, ce sont les
performances (le jeu saccade au bout d'un moment) et un code où chaque retour de joueur est
risqué à implémenter. Le chantier pose la base définitive : un seul modèle ECS
([ECS](../ecs.md)), rangé par domaine ([architecture](../code-structure.md)), sur lequel les IA
travaillent de façon cadrée.

## Règles du chantier

- **Fonctionnalités gelées.** L'utilisateur décide de la fin du gel.
- Casser temporairement est permis ; garder deux façons de faire ne l'est pas : chaque PR
  supprime le code qu'elle remplace.
- **Pas de mesure ni d'optimisation de performance pendant le chantier** : la structure bouge
  encore. On mesure une fois la base en place, avant toute optimisation, jamais à l'aveugle.
- Un nouveau comportement (insectes en boids, physique des volants…) est une fonctionnalité :
  après le gel, sur la nouvelle base.

## Acquis

- Client regroupé par Vite ; code rangé par domaine ; tout passe `tsc` sans `@ts-nocheck`.
- `client.ts` et `game.ts` découpés en modules de domaine (`*-frame.ts` côté client,
  `*-methods.ts` et systèmes côté serveur) ; plus aucun domaine n'importe `app/`.
- Corps des commandes typé `Received`, instantané typé `RoomSnapshot`.
- Chaque salle a son monde ECS et son pas `ROOM_SCHEDULE` ; y sont des entités : engins (une
  seule fiche par engin, `Hosted` quand la salle le simule), défenses au sol, armes lourdes en
  vol, âmes du purgatoire, colis, insectes au sol.
- Le client a un seul monde ECS : engins (l'engin piloté change de propriétaire par
  `setOwner`), essaim et âmes, avec un composant `Model`.

## Étapes restantes, dans l'ordre

1. **Boucle fixe du serveur.** Une salle avance aujourd'hui à chaque commande reçue et toutes
   les 250 ms (`createGameServer`), d'un pas égal au temps écoulé : la marche des insectes et
   les vagues dépendent de ce découpage. Cible : chaque salle active avance à pas fixe (30 Hz) ;
   les commandes sont mises en file et appliquées au début du pas.
2. **Données ECS en colonnes de nombres.** Ce qu'un système parcourt (position, vitesse, PV,
   minuteries, états codés en nombres) devient un champ de `defineComponent` ; `Refs` reste
   pour ce qui n'est pas une donnée (modèle Three, corps Rapier). Les fiches rangées dans un
   `Refs` (`Vehicle`, `Placed`, `GroundWalker`, `Queued`, `Dropped`, `Launched`, `Snapshot`) se
   décomposent à mesure que des systèmes les parcourent, insectes d'abord. La capacité
   d'entités devient propre à chaque monde (aujourd'hui `SLOT_CAPACITY`, 16 384 pour tout le
   processus).
3. **Le serveur envoie l'état.** Aujourd'hui chaque client demande `sync` toutes les 100 à
   250 ms sur le canal fiable et reçoit un instantané JSON complet. Cible : à chaque pas, le
   serveur pousse ce qui a changé, en binaire par deltas acquittés pour ce qui bouge
   (`src/engine/ecs/ecs-replication.ts`), en JSON fiable pour les événements rares.
4. **Reste de l'ancien code** : combat à pied ; objet `game` du client (table d'accesseurs) ;
   environ 500 `any` et 130 `Untyped` ; branches `kind ===` restantes, vers des tables ou des
   composants ; noms d'une lettre, module par module avec leur typage.

Ensuite : mesurer sur une longue partie (durée d'image, pas du serveur, mémoire, entités,
appels de dessin, taille des messages), puis optimiser.

## Dette connue

- Les champs du protocole JSON gardent des noms courts (`p`, `q`, `v`…) : l'envoi binaire de
  l'étape 3 les remplace.
- Les pages de `docs/` citent encore des scripts de test supprimés (texte, pas des liens) : à
  reprendre en touchant leur domaine.
- `src/app/server/udp-native.test.mjs` a échoué deux fois sur la suite complète, sans trace ;
  ses ports sont sous la plage éphémère de Linux depuis. À surveiller.

## Outillage

Codemods de `scripts/codemod/` : scripts qui réécrivent le code sur son arbre syntaxique
(parseur `rolldown/experimental`), en respectant les portées. Après chaque passe :
`npx prettier --write`, `npm run check`, `npm run e2e`.

- `extract.mjs` déplace des fonctions vers un module `create…(ctx)` ; `free.mjs` liste les
  identifiants libres d'un module ; `deps.mjs`, `lets.mjs`, `shadow.mjs` inventorient
  dépendances, `let` et ombres.
- `to-object.mjs` change des `let` en propriétés d'un objet ; `split-class.mjs` déplace des
  méthodes d'une classe vers un module de domaine ; `name-listeners.mjs` nomme les écouteurs.
- `annotate-any.mjs`, `fix-index.mjs` : typage de départ.
- `rename-params.mjs`, `name-from-collection.mjs`, `rename-identifier.mjs` : renommages.
