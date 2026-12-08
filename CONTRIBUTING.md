# Contribuer

Consignes de travail : [AGENTS](AGENTS.md) ; pour coder : [guide du développeur](docs/developer-guide.md).
Les tâches vivent dans les issues GitHub ; un travail qui dépasse une session garde en plus sa
[note de reprise](docs/tasks/README.md).

1. Une branche et une PR par sujet ; `Closes #123` pour une issue terminée, `Refs #123` sinon.
2. `npm run check` vert en local, puis `npm run e2e` si Playwright est disponible.
3. Dans la PR : ce qui change, ce qui a été vérifié, ce qui ne l'a pas été. Un essai en jeu
   non fait est dit comme tel.
4. L'auteur fusionne en squash (à la main ou par auto-merge) une fois tous les contrôles
   verts, dont `Docker build`. Si une autre PR fusionne avant, intégrer `origin/main`,
   relancer les contrôles et pousser.
5. Un contrôle rouge ou une protection qui bloque : laisser la PR ouverte et le dire, ne
   jamais contourner.

La production suit `main` automatiquement ([déploiement](docs/operations.md#déploiement)) ;
le VPS et ses secrets restent hors du dépôt.
