# Serveur et réseau

Un seul processus Node garde toutes les salles en RAM, sans base de données : un redémarrage
efface monnaie, joueurs, vagues et achats. Les salles sont des salles
[Colyseus](https://docs.colyseus.io/) ; le navigateur les joint en **WebTransport** (HTTP/3 sur
UDP), ou par un **WebSocket** quand le navigateur ou le réseau n'a pas WebTransport. Livraison :
l'image Docker `latest` publiée à chaque commit sur `main` ([Docker](docker.md),
[exploitation](operations.md)). Qui simule quoi : [autorité et corps partagés](walking-network.md).

## Démarrage et variables

```sh
npm ci
npm start
```

Le processus sert le client, `/healthz` et la recherche de salle sur HTTP 3000, qui porte aussi le
WebSocket de secours : ce port va derrière un proxy HTTPS qui conserve l'en-tête Host et laisse
passer les WebSockets. WebTransport écoute sur son propre port **UDP 4433**, publié directement
vers la VM : un proxy HTTP comme Traefik ne le transporte pas. Une seule instance possède les
salles.

| Variable            | Défaut    | Usage                                                      |
| ------------------- | --------- | ---------------------------------------------------------- |
| `HOST`              | `0.0.0.0` | Adresse d'écoute, HTTP et UDP                              |
| `PORT`              | `3000`    | Port HTTP, joint par le proxy HTTPS                        |
| `WEBTRANSPORT_PORT` | `4433`    | Port UDP de WebTransport, annoncé tel quel aux navigateurs |

WebTransport exige TLS, mais pas le certificat du domaine : le serveur fabrique le sien au
démarrage (ECDSA P-256, valable 10 jours) et donne son empreinte SHA-256 avec chaque place ; le
navigateur l'épingle (`serverCertificateHashes`, Chrome et Edge 100+, Firefox 125+, Safari 26.4+).
Un navigateur n'épingle qu'un certificat valable 14 jours au plus : le serveur en fabrique un
nouveau dès que le sien a un jour et qu'aucune session WebTransport n'est ouverte, et au plus
tard à 8 jours (les sessions ouvertes se reconnectent ou passent au WebSocket). Aucun fichier de
certificat, aucun renouvellement à faire hors du processus. Le certificat Let's Encrypt du domaine
ne sert qu'au proxy HTTPS de la page.

Une session WebTransport fermée avant son premier message (onglet fermé pendant l'entrée,
navigateur passé au secours) laisse une promesse rejetée que `@colyseus/h3-transport` n'attend
pas : `src/app/server/web-transport.ts` l'écarte, sinon elle arrêterait le serveur et toutes ses
salles.

`GET /healthz` indique `storage: ram`, `transport` (`webtransport`, ou `websocket` sans port
UDP ou quand la bibliothèque HTTP/3 native ne se charge pas : elle demande la glibc 2.38 ou plus
récente, d'où l'image Debian trixie) et le nombre de salles : il vérifie le processus, pas l'ouverture du pare-feu UDP.

## Rejoindre une salle

`src/engine/net/game-connection.ts` (navigateur) et `src/app/server/index.js` (serveur) :

1. Le navigateur demande une place : `POST /matchmake/joinOrCreate/game` avec son nom, son
   apparence, sa clé d'identité et le code de salle. Le serveur range le code (3 à 10 lettres ou
   chiffres, en majuscules, `roomCode`) : chaque code est sa propre salle Colyseus
   (`filterBy(['code'])`), ouverte par le premier qui le nomme, qui choisit aussi son plan. La
   réponse ajoute le port WebTransport et l'empreinte du certificat en cours.
2. Si le navigateur a `WebTransport`, il consomme la place en WebTransport ; s'il n'a pas ouvert en
   5 s (`WEBTRANSPORT_OPEN_MS`), il demande une autre place et la consomme par WebSocket, sur le
   même domaine que la page. Le HUD affiche « UDP » ou « TCP (SECOURS) ».
3. Le navigateur demande `joined` : son identifiant de pilote, sa clé d'identité (gardée par onglet
   et par salle dans `sessionStorage`, elle lui rend sa couleur et son lit) et son état de départ.

La salle (`GameRoom`, `src/app/server/game-room.ts`) n'est qu'un transport : elle passe chaque
commande et chaque mouvement au `Game` (`src/app/server/game.ts`), qui tient les règles.
L'identité vient de la connexion, jamais du champ `id` d'une requête.

## La vue de la salle

L'état de la salle part en Schema Colyseus (`RoomView`, `src/engine/net/room-view.ts`), une
vitrine du monde ECS, jamais une seconde vérité : avant chaque envoi, toutes les 50 ms
(`PATCH_MS`), la salle l'écrit depuis l'instantané du monde (`writeRoomView`) et Colyseus
n'envoie que ce qui a changé. Le navigateur la relit en instantané du jeu (`RoomViewReader`) et le
donne au jeu au plus toutes les 100 ms (`STATE_MS`) ; il l'écarte pendant qu'une montée ou une
descente d'engin attend sa réponse.

- **Mouvement des pilotes et des engins** : une colonne Schema par nombre (`motionView`,
  `src/engine/net/motion-fields.ts`), flottants 32 bits pour positions, vitesses et
  orientations ; seuls les nombres changés partent.
- **Fiches** : le reste d'un pilote ou d'un engin, et chaque autre champ de la salle (base,
  arène, effets…), en un texte JSON chacun, renvoyé entier quand il change.
- **Nombres qui changent à chaque pas** : hors des fiches, sinon elles repartiraient à chaque
  patch. Le `seen` d'un pilote et la `revision` des réserves d'un engin voyagent dans le `tick`
  de leur vue, le `time` et la `revision` de la base et de l'arène dans `ticks`. Une salle où
  personne ne bouge envoie environ 150 octets par patch (5 Ko avant).
- **File du purgatoire** : une ligne JSON par âme d'insecte (`queue`, par identifiant d'âme).
  Un patch ne porte que les âmes arrivées, parties ou servies, quelle que soit la longueur de
  la file ; le lecteur rend le même tableau pour une ligne inchangée, ce qui dit au jeu quelles
  âmes laisser telles quelles (`acceptPurgatory`).
- **Roster** : un texte JSON par insecte de la vague ; une nouvelle vague le remplace, une
  apparition ne fait qu'ajouter. Il ne voyage que là, pas parmi les fiches (300 Ko à la
  vague 12, qui repartaient entiers à chaque apparition).
- **Insectes au sol** : position (deux flottants), cap (un angle sur 16 bits, au dix-millième
  de radian) et arrivée, en colonnes : 12 à 15 octets par insecte qui bouge. C'est le gros d'un
  patch en vague (environ 5 Ko à la vague 12, à 20 patchs par seconde, alors que le navigateur
  ne lit la vue que 10 fois par seconde : les envoyer un patch sur deux reste à faire, avec
  leur propre horodatage).
- **Dégâts** : chaque joueur reçoit les siens par un message `damage`, jamais les autres.

Toute la vue est fiable : un patch peut dépasser la taille d'un datagramme, que WebTransport
jetterait entier. Dette connue : une grosse fiche (base quand on y marche, effets, liste des
insectes tués) repart entière à chaque changement.

## Mouvements

Le navigateur envoie toutes les 50 ms (20 Hz), par le canal non fiable
(`sendUnreliable('motion')`), un message numéroté et daté de sa capture (`at`) qui porte deux
mouvements, chacun celui d'une entité :

- `pilotMotion`, celui du joueur (`PilotMotion`, `src/mechanics/player/pilot-motion.rules.ts`) :
  engin et siège, tir, coups tirés et ricochets, direction de visée, corps qui marche (`ground`)
  et missile guidé ;
- `vehicleMotion`, celui de l'engin qu'il pilote (`VehicleMotion`,
  `src/mechanics/vehicle/vehicle-motion.rules.ts`), `null` hors du siège du pilote : pose,
  vitesses, rotation (dans les axes du monde), PV et commandes (gaz, direction, collectif,
  remorque…).

La salle vérifie chaque mouvement champ par champ (`checkedPilotMotion`,
`checkedVehicleMotion`) : un champ inconnu ne passe pas, une commande hors de sa plage y
revient, une absente prend sa valeur de repos, une pose ou un corps malformé refuse le message.
Elle ignore aussi un message plus ancien que le dernier reçu ou au-delà de 60 par seconde. Le
`Game` (`move`) ignore celui qui précède le dernier changement de vie, de poste ou de mode du
joueur (incarnation, occupation, mode, engin, siège), garde le mouvement du joueur (`state`) et
n'applique celui de l'engin (`moveByPilot`) que si le joueur en est le pilote et vole.

La salle relaie aussitôt à chaque autre joueur, seul dans son datagramme, avec son numéro et son
heure de capture, ce qu'elle a gardé : le mouvement du joueur tel que le serveur le tient (un
tir sans arme n'en est pas un) et celui de l'engin s'il a été appliqué, sinon `null`. Un joueur
en WebSocket le reçoit sur ce canal fiable. Le destinataire vérifie à son tour les deux
mouvements et les suit chacun sur sa piste (`MotionTrack`, `src/engine/net/network.ts`) : une
par joueur, une par engin et pilote qui le relaie (`src/app/client/connection.ts`). Le relais
(un objet MessagePack, environ 700 octets au plus) tient dans un datagramme. Quand il se tait
plus de 750 ms, l'engin se dessine à l'état que la vue de la salle en donne, extrapolé, et le
joueur à son mouvement gardé par le serveur (`fresh`).

Dette connue : chaque mouvement part entier, sans image clé ni delta ; à 50 joueurs, compter de
l'ordre de 0,5 Mo/s reçus par joueur.

## Commandes

Une commande est une requête Colyseus (`room.request('command', { path, body })`) : signatures,
achats, tirs, impacts, changements de monde. Sa réponse est la sienne (`{ reply }`), ou
`{ state: true }` quand c'est l'état de la salle : la salle envoie alors le patch avant la
réponse, et le navigateur résout la commande avec la vue relue. Un refus rejette la requête avec
`{ status, error }` (statuts de type HTTP : 400, 404, 409, 429…), montré au joueur. Au-delà de
120 commandes par seconde, une commande reçoit 429 sans être exécutée ; la connexion reste. Une
commande sans réponse après 20 s échoue, sans réessai. Achats, tirs et impacts ont leurs
identifiants métier, qui empêchent une double exécution. L'hôte d'une scène à pied (bureau,
purgatoire) envoie en plus `ground-report`
(`src/mechanics/walking/client/walk-network.frame.ts`) toutes les 100 ms tant qu'il a des
figurants à signaler.

## Coupures et départs

Un joueur part par sa connexion, jamais par son silence : à chaque pas, la salle compte présent
chaque membre dont la connexion est ouverte ou attend de revenir (`present`), même si sa page,
occupée à compiler ses shaders ou cachée en arrière-plan, n'envoie rien. Le délai de présence
(`PRESENCE_MS`, 12 s sans message) ne retire plus que les pilotes sans connexion.

Une connexion coupée sans départ volontaire garde son pilote (corps, siège, vie, papiers) 30 s
(`RECONNECT_SECONDS`) : Colyseus la rétablit seul pendant ce temps, sans recharger la page ; la
physique locale continue et le HUD affiche « RECONNEXION… ». Passé ce délai, le pilote part et le
jeu demande de recharger. À `pagehide`, le navigateur quitte la salle, ce qui libère aussitôt siège
et pilote ; recharger la page crée donc un nouveau pilote, qui garde sa couleur et son lit par sa
clé d'identité.

## État en mémoire

`src/app/server/game.ts` garde objets, `Map` et `Set` par salle ; ses opérations sont synchrones,
sans SQL, disque ni attente réseau. Chaque salle Colyseus avance son monde par pas fixes de 1/30 s
(`ROOM_STEP_SECONDS`, `src/common/server/room.ts`, `setSimulationInterval`) : les systèmes
reçoivent toujours ce pas, quel que soit le rythme des commandes. Une commande rattrape d'abord les
pas dus, puis agit sur la salle telle qu'à son arrivée. Une salle sans joueur ferme après 30 min.
Les engins détruits sans occupant sont retirés après 15 s. Les registres d'impacts et de tirs sont
limités à 128 000 entrées : la limite refuse de nouveaux éléments (429) sans oublier les doublons.

## Vérifier

```sh
npm test
npm run e2e
```

`src/app/server/game-room.test.mjs` joue deux clients réels (WebSocket) contre le serveur :
entrée, mouvement relayé, commandes, refus, débit, départ et coupure rétablie.
`src/engine/net/room-view.test.mjs` vérifie l'aller-retour de la vue, `src/app/server/ram-game.test.mjs`
le domaine en mémoire. `npm run e2e` fait jouer deux Chromium en WebTransport ;
`scripts/smoke-image.ts` joue en WebTransport contre l'image construite.

Ces essais locaux ne mesurent ni la latence Internet, ni les réseaux qui bloquent l'UDP, ni la
charge maximale de la VM : après installation, jouer à deux navigateurs sur des réseaux distincts
et vérifier « UDP » dans les deux interfaces.
