# Spécifications : Intégration Lichess Explorer

## Objectif
Afficher les statistiques de la base de données Lichess pour aider à la construction du répertoire.

## Source de données
- API : `https://explorer.lichess.ovh/lichess`
- Rafraîchissement : À chaque changement de FEN dans le store.

## Fonctionnalité : Arbre d’ouverture (Mode Build)

### Besoin utilisateur
Dans une position (FEN) donnée, afficher :
- **Les coups les plus joués** (SAN) + **nombre de parties**.
- **Le score Blanc / Nul / Noir** sous forme d’une **barre** segmentée (blanc / gris clair / noir) proportionnelle.
- Un **filtre ELO** basé sur les tranches proposées par Lichess.

### UI (implémentée)
- Un bloc **« Parties Lichess »** à droite de l’échiquier (onglet Moteur sur téléphone).
- Nom de l’ouverture, puis les 8 coups les plus joués, avec :
  - **SAN**, évaluation du moteur s’il est en marche, **nombre de parties**
  - **Barre Blancs / nulles / Noirs**, avec les **%** quand la place suffit.
  - Un clic joue le coup (via UCI).
- **« Niveau des joueurs »** : tranches 1600–1800, 1800–2000, 2000–2200 et 2200–2500, à cocher (au moins une).

### API utilisée
Endpoint :
- `GET https://explorer.lichess.ovh/lichess`

Paramètres (utilisés) :
- `fen` : FEN de la position courante.
- `variant=chess`
- `moves=8` : limite du nombre de coups renvoyés.
- `ratings=1600,1800,2000,2200,2500` : buckets ELO sélectionnés (liste séparée par des virgules).

### Authentification (temporaire / dev)
Depuis **mars 2026**, `explorer.lichess.ovh` renvoie **HTTP 401** sans authentification.  
Choix actuel (temporaire) : **Personal Access Token** côté frontend via variable d’environnement :
- `VITE_LICHESS_TOKEN` dans `.env` (fichier ignoré par git)
- Requête avec header `Authorization: Bearer <token>`

### Réponse attendue (partiel)
Champs utilisés :
- `opening` : `{ eco, name }` (optionnel)
- `moves[]` : `[{ uci, san, white, draws, black, ... }]`
- `queuePosition` (optionnel)

### Contraintes & robustesse
- **Debounce** sur les changements de FEN/filtre (250 ms) pour limiter les appels.
- **AbortController** pour annuler les requêtes en vol lors d’un changement rapide de position.
- **Cache en mémoire côté client** (clé = `fen + ratings`) pour éviter de refetch les mêmes positions dans la session.
- Un message par cas, avec « Réessayer » : trop de demandes (**HTTP 429**), demande refusée (jeton expiré), Lichess injoignable. Sans jeton, le bloc explique comment le relier.

### Fichiers
- Requêtes : `src/lib/lichessExplorer.ts` (aussi utilisé par les puzzles pour nommer les ouvertures)
- UI : `src/features/build/components/OpeningExplorer.tsx`
