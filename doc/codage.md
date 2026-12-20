# Conventions de code

Le détail de la philosophie de test et de la CI est dans `CLAUDE.md` ; ce fichier fixe les conventions du quotidien.

## À faire

- Commits au format conventionnel `type(portée): sujet`, à l'impératif, qui disent le pourquoi (hook : `git config core.hooksPath .githooks`). La version se déduit des commits : ne jamais l'écrire à la main.
- Ajouter un test à côté du fichier modifié ; couverture et mutation restent à 100 %.
- Le serveur est garant de la donnée (DATA-01…03 du guide) : un total ou un verdict se calcule une seule fois, côté serveur (`totalPrice` / `withTotal` dans `worker/reservations.ts`, porté par `ListState.total`) ; le client l'affiche sans le recalculer.
- Garder la logique dans des fonctions pures, la coque (DOM, réseau, stockage) la plus fine possible.
- Un nouveau module s'ajoute aux `targets` de `stryker.config.mjs`.

## À éviter

- Baisser un seuil (couverture, mutation) ou ajouter un `Stryker disable` sans raison écrite.
- Importer à rebours des couches (voir `doc/architecture.md`) : `npm run lint` échoue.
- Référencer une action GitHub par un tag : toujours par SHA.
