# Spec — Évaluation Stockfish (build)

## Objectif

Fournir une analyse de position **locale** en mode Build via **Stockfish.js 17.1**, variante **lite single-threaded** du paquet npm `stockfish` (WASM ~7 Mo, pas de `SharedArrayBuffer` / en-têtes COOP/COEP).

## Composants

1. **Assets** (`public/stockfish/`)
   - `stockfish.js` : bundle Emscripten (copié depuis `node_modules/stockfish/src/stockfish-17.1-lite-single-03e3232.js`).
   - `stockfish.wasm` : binaire WASM (copié depuis le fichier `-lite-single-*.wasm` renommé). Le moteur charge par défaut `stockfish.wasm` dans le même répertoire que le script.

2. **Script post-install** (`scripts/copy-stockfish.mjs`)
   - Exécuté après `npm install` pour peupler `public/stockfish/` (fichiers volumineux ignorés par git).

3. **Client moteur** (`src/lib/stockfishClient.ts`)
   - Instancie un `Worker` pointant vers `/[BASE_URL]stockfish/stockfish.js`.
   - Protocole **UCI** par `postMessage(string)` ; réponses en chaînes (souvent une ligne par message).
   - Séquence d’init : `uci` → attente `uciok` → `isready` → `readyok`.
   - Analyse : `ucinewgame` (optionnel), `position fen <FEN>`, `go depth <n> movetime <ms>`.
   - Les lignes `info` sont lues par `parseEngineLines` (`src/lib/engineEval.ts`). Stockfish note pour le camp au trait : le score est remis du point de vue des **Blancs**.
   - Une analyse abandonnée (position changée) envoie `stop` et laisse la place à la suivante.

4. **UI Build** (`EnginePanel`, `useEngine`)
   - Bouton **Démarrer / Arrêter** ; à l’arrêt, ou hors de la page Construire, le worker est terminé.
   - **Score** et son sens en mots (« Position égale », « Les Blancs sont un peu mieux »…), barre horizontale blanc / noir.
   - Les **deux meilleures lignes**, en SAN.
   - **Parties Lichess** : évaluation de la position **après** chaque coup proposé.

## Paramètres par défaut

- Position affichée : profondeur **18**, `movetime` **1500 ms**, `MultiPV` **2**.
- Coups de la liste Lichess : profondeur **10**, `movetime` **300 ms**, l’un après l’autre.

## Limitations

- Premier chargement WASM perceptible ; analyse séquentielle sur la liste explorer pour éviter de saturer le worker.
- Pas d’analyse en mode Train (hors scope).
- Licence **GPL** du moteur : redistribution conforme au paquet upstream.

## Évolutions possibles

- Réglages utilisateur (profondeur / temps).
- Variante Chess960 si le répertoire le supporte (`UCI_Chess960`).
