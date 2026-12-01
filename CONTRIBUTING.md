# Contribuer

Consignes de travail : [AGENTS](AGENTS.md). Les issues GitHub sont le seul suivi des tâches.

1. Une branche et une PR par sujet ; `Closes #123` pour une issue terminée, `Refs #123` sinon.
2. `npm run check` vert en local, puis `npm run e2e` si Playwright est disponible.
3. Dans la PR : ce qui change, ce qui a été vérifié, ce qui ne l'a pas été. Un essai en jeu
   non fait est dit comme tel.
4. Auto-merge en squash ; GitHub fusionne quand le contrôle requis `Docker build` passe.
   Si une autre PR fusionne avant, intégrer `origin/main`, relancer les contrôles et pousser.
5. Un contrôle rouge ou une protection qui bloque : laisser la PR ouverte et le dire, ne
   jamais contourner.

La production suit `main` automatiquement ([déploiement](docs/operations.md#déploiement)) ;
le VPS et ses secrets restent hors du dépôt.
