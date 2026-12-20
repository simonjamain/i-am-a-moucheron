# Exploitation et vérifications

## Déploiement

Chaque commit sur `main` déclenche [docker.yml](../.github/workflows/docker.yml), qui publie
`ghcr.io/simonjamain/i-am-a-moucheron:latest` et un tag `sha-<commit>`. Un environnement
extérieur au dépôt récupère périodiquement `latest` et la déploie sur le VPS. Il n'y a pas
d'autre cible de publication ; les contributions ne provisionnent pas de serveur et
n'affirment pas une installation sur le VPS sans accès et résultat vérifiés.

Le serveur Node garde les salles en RAM : un redémarrage, donc chaque déploiement, efface
les parties. C'est voulu : l'instance qui suit `latest` sert à suivre le développement ; une
autre instance, mise à jour une fois par nuit, sert aux parties qui ne doivent pas être
coupées. HTTP sert les assets, `/healthz` et la recherche de salle ; le gameplay passe en
WebTransport sur UDP, avec un secours WebSocket. HTTPS, certificat, pare-feu et port UDP :
[serveur et réseau](networking.md). Image locale : [Docker](docker.md).

## Lancer en local

```sh
npm ci
npm run dev         # serveur de jeu + Vite (rechargement à chaud), http://localhost:3000
npm run build       # client de production dans dist/
npm start           # serveur de production, sert dist/
```

Node 22.18+. `scripts/build-info.ts` (appelé par Vite et `npm test`) écrit `VERSION` et
`src/app/client/changelog-recent.ts` depuis l'historique Git ([nouveautés](changelog.md)).
Le serveur sert `dist/` depuis la mémoire (`src/app/server/client-assets.ts`) : fichiers de
`/assets/` à empreinte, en cache permanent ; page d'entrée sans cache. Scripts, styles et
WebAssembly partent compressés (brotli, sinon gzip, selon `Accept-Encoding`) : chaque fichier
est compressé à sa première demande, puis gardé en mémoire. Le client pèse 17 Mo, 9 Mo
compressé.

## Tests

`npm test` construit le client puis lance `node --test` sur `src/**/*.test.mjs`, chaque fichier dans
son propre processus. `node --test src/engine/ecs/ecs.test.mjs` en lance un seul. Les tests
couvrent ce qu'on ne voit pas en jouant : ECS, réseau, physique, règles ([AGENTS](../AGENTS.md#tests)).
Un test qui ouvre un port prend le port 0 ou un port UDP qui lui est propre, sous 32768 :
au-dessus, la plage éphémère de Linux (32768-60999) peut le donner à un socket client d'un
autre test en parallèle.

`npm run e2e` fait rejoindre une même salle à deux pages Chromium en WebTransport, sur un
serveur local (`scripts/e2e-browser-motion.mjs`) ; il exige Playwright,
installé à la volée par la CI. Il prouve la connexion WebTransport et le relais des mouvements
en loopback, pas le rendu GPU, le WAN ni le confort.

## Contrôles avant une PR

```sh
npm run check      # format, types, tests, liens et chemins cités de la doc
npm run e2e        # si Playwright est disponible
node scripts/build-info.ts && docker build -t i-am-a-moucheron:local .
```

La CI (`docker-build.yml`) fait tout dans le seul job requis, `Docker build` : `npm run check`,
`npm run e2e`, puis image construite et partie WebTransport jouée contre elle
(`scripts/smoke-image.ts`).

## Intégration continue

| Workflow / job                             | Rôle                                                                                                 |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `Docker build validation` › `Docker build` | `npm run check`, `npm run e2e`, puis image construite et partie jouée contre elle (`smoke-image.ts`) |
| `Docs site`                                | site de documentation en mode strict ; publication depuis `main` ([site](site.md))                   |
| `Meshy asset tooling validation`           | outil GLB ([pipeline d'assets](asset-pipeline.md))                                                   |
| `Conflict alert`                           | à chaque push sur `main`, label `conflit` et commentaire sur les PR devenues conflictuelles          |
| `Build and publish Docker image`           | publication GHCR sur `main` ([déploiement](#déploiement))                                            |

Les contrôles requis pour fusionner sont configurés dans la protection de `main`, hors du
dépôt ([Docker](docker.md#contrôle-de-contribution-et-protection-de-main)).

## Limites de validation

Selon le changement, l'essai en jeu couvre : entrer et signer chaque poste, deux joueurs
sur des sièges différents, achats, tirs, sortie, chute, purgatoire, lit personnel et
repli au départ. Distinguer les contrôles de domaine des interactions humaines réellement
exécutées.

Un navigateur de contrôle sans GPU ne crée pas de contexte WebGL matériel et ne confirme
pas une partie WebTransport sur son réseau ; le chargement du client, les panneaux et la géométrie
restent testables, et les images comparatives des modèles sont des projections
CPU. Pointer Lock, confort du pilotage, tactile, écoute, charge maximale et WAN se
vérifient sur le VPS. La capacité configurée (100 joueurs par salle, `maxClients` de
`src/app/server/game-room.ts`) ne prouve pas les performances à cette charge ; la cible de jeu reste
un groupe de 5 à 10 joueurs ([performances](performance.md)).
