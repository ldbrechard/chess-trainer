# Puzzle Mode Spec

## Goal

Offer puzzles that come from the openings of a repertoire, using Lichess opening tags as the matching key.
Only **useful tags** (known to exist in `puzzles_v2`) are kept.

## User Flow

1. The user opens the `Puzzles` tab. The series starts at once, on the repertoire opened last (or the first one with moves).
2. "Ouvertures de" changes the repertoire, "Facile / Moyen / Difficile" the difficulty (kept in localStorage).
3. From Build, the "…" menu opens the puzzles of the position shown: only the lines that go through this move are used.

The series stays open while other pages are shown (`usePuzzles` lives in `BuildMode`).

## Opening Tag Selection Algorithm

`findOpeningTags` (`puzzleOpenings.ts`):

1. List the lines of the repertoire, from the start to each last move (40 at most).
2. Ask Lichess for each line (`play=` parameter, one request per line, 4 at a time): it answers with the last named opening of the line.
3. Turn the name into a tag: no diacritics, `_` between words.
4. Keep the nearest useful tag:
   - from the curated list first (`puzzleOpeningTags.ts`),
   - otherwise from the database, removing the trailing `_...` part until puzzles exist,
   - otherwise the line is ignored.
5. Sort the tags, most frequent first.

Names are cached until the app is closed; failures are not.

## Puzzle Selection Rules

- Query source table: `public.puzzles_v2`.
- Keep only puzzles where side to move matches repertoire side:
  - repertoire `white` => puzzle `playerTurn = 'w'`,
  - repertoire `black` => puzzle `playerTurn = 'b'`.
- Prefer unseen puzzles using local played-id history (localStorage).
- If no unseen candidate remains, allow replay from already seen set.

## Session Result Rules

The rules are in `puzzleSession.ts` (no React, tested).

- A wrong move does **not** skip to the next puzzle: the user may retry until solved.
- A puzzle missed once stays missed, even if solved later. "Montrer le coup" and leaving an unsolved puzzle count as missed.
- Any checkmate is accepted, even if it is not the move of the solution.
- Results are clickable, to see a puzzle again. It never changes its result, and "Puzzle suivant" goes back to the first puzzle never seen.
- After the last puzzle: "Serie terminee", then a new series.

## UI/UX Details (`PuzzlesScreen`)

- "Montrer le coup": violet arrow on the board, and the move in the title. The user can play it to see what follows.
- Once solved: the whole line.
- Every problem has its own message, with an action when there is one: no moves, no Lichess token, no cloud, no known opening, no puzzle (sign in when signed out), Lichess or cloud failure (try again).
- No timer.
