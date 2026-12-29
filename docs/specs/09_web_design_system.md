# Web Design System (Desktop)

This document defines the web-only design system and layout rules for Opening Grinder.
Every page has a phone version, built from the same components (`phone` prop) and the same classes.

## Implemented theme (web shell)

Single light study theme (**Soft Pro / Lumina Gambit**), scoped via the `.web-shell` class in CSS:

- Background: `#F8FAFC` with white surfaces.
- Primary / CTA (`--primary`): `#2A14B4`.
- Accent (`--accent`): `#4338CA`.
- Typeface: `Manrope`.
- Card radius: ~`12px` (`--web-radius`).

## Shared Web Layout

Desktop keeps a shared information architecture based on the approved mockups:
1. Global top bar (`AppHeader`, full width, sticky):
   - left: logo + app title, then the main navigation: Today, Repertoires, Puzzles, Progress
   - right: last sync, training streak, unified sync + profile container
2. Main content area (`.session-screen`, with `.page` for the 1120px column; Today goes to the edges):
   - Today
   - Repertoires
   - Build workspace (belongs to Repertoires in the navigation)
   - Puzzles
   - Progress

There is no side menu. Statistics open from the profile menu, board settings from Build and from a session.
On a phone the same navigation is a bottom bar (`AppTabBar`); Build adds its own tabs under the board and a back button.

## Today Layout (Mockup-Aligned)

`TodayScreen` is the first page. Its content comes from `buildTodayPlan` (`todayPlan.ts`), computed with the repertoire overview.

- Coloured block, one main action:
  - something to review: total (reviews + new positions), first position of the session, "Commencer la revision"
  - session paused: "Reprendre la session"
  - everything done: day of the next review
  - repertoires without positions, or no repertoire: how to start (create with White or Black, sign in, import)
- One session per repertoire. Order: most reviews first, then the most recently trained.
- The number shown is the length of the session: both use `splitFsrsQueue`. New positions keep the same order all day, so the board shown is the first question.
- List of the repertoires to review: acquired / in progress / to discover, "Reviser", "Ouvrir".
- Stubborn positions: missed on the first attempt in at least 2 sessions over 30 days, and not acquired. 3 at most.
- Recomputed after a session, an edit or a sync, and when the app comes back on screen on another day.
- Styles: `.app-*` (navigation) and `.today-*`, on top of the `.session-*` classes.

## Repertoires Layout

`RepertoiresScreen` uses the same data as Today (`TodayPlan.repertoires`).

- Two sections: with White, with Black.
- Row: board, title, description, first moves, number of moves and positions; what there is to review today, or the day of the next review; acquired / in progress / to discover.
- Actions: "Reviser" (only when something is due) or "Reprendre" (paused session), "Ouvrir", and "..." for rename, export, share, delete.
- Phone: the whole row opens Build, where the "..." menu has the same actions.

## Build Layout

See `02_build_mode.md`. From 1280px: moves, board, details. From 1024px: the details go under the board. The board never needs scrolling (`--board` depends on the window height).

## Puzzles Layout

See `08_puzzle_mode.md`. Board on the left, question, results and settings on the right. On a phone the settings open from the header.

## Progress Layout

`ProgressScreen`, computed by `summarizeProgress` (`progress.ts`) with the repertoire overview.

- Acquired positions over all the positions to know, streak, first-try rate (average per session).
- Moves played per day over 21 days; reviews of today and of the next 5 days (new positions are only counted for today).
- Table by repertoire (desktop only).

## Shared Pieces

- `.session-btn` (`.is-primary` for the main action, one per page or per row), `.session-icon-btn`, `.chips` (small choices), `.select`, `MasteryBar`, `ActionMenu` ("..." button), `AppToast` (messages, on every page).
- Buttons are 48px high, 44px in dense places.

## Training Session Layout

- Question, correction and summary screens take the whole window on desktop and phone: no top bar, no navigation.
- Styles: `.session-*` classes in `src/index.css`, light theme only, like `.web-shell`.
- Colors: `--session-line` (borders), `--session-tint` (notes, move chips), `--session-wrong` (played move). The right move uses `--primary`. The board arrows use the same colors (`SESSION_BRUSHES` in `Board.tsx`).

## Current Implementation Scope

- Web tokens live on `.web-shell` (no alternate web theme in settings).
- Implemented mockup-aligned global shell:
  - top bar with the main navigation
  - Today, Repertoires, Build, Puzzles and Progress pages rendered inside the same shell
- The dialogs (create, import, share, settings...) keep their older layout; only their buttons follow the new pages.

## Guardrails

- New web modules should consume existing CSS variables (`--bg`, `--text`, `--accent`, etc.).
- Keep this file updated whenever:
  - new web primitives are introduced,
  - token names change,
  - layout hierarchy is modified.
