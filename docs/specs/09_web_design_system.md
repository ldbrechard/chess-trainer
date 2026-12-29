# Web Design System (Desktop)

This document defines the web-only design system and layout rules for Opening Grinder.
The Today screen, the main navigation and the training session are shared with the phone; the rest of the mobile UX is left unchanged.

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
   - left: logo + app title, then the main navigation: Today, Repertoires
   - right: last sync, training streak, unified sync + profile container
2. Main content area (`.app-page`, except Today which goes to the edges):
   - Today
   - Repertoires
   - Build workspace (belongs to Repertoires in the navigation)

There is no side menu. Statistics open from the profile menu, board settings from Build and from a session.
On a phone the same navigation is a bottom bar (`AppTabBar`); Build keeps its own tabs and a back button.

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

- Repertoire cards:
  - title + optional short description (small italic)
  - mastery percentage
  - positions count (not variations)
  - max depth
  - last train date
  - FSRS due count (moves pending proxy)
- Actions next to the title:
  - create repertoire
  - import repertoire
  - explore repertoires

## Build Layout (Mockup-Aligned)

- Header row inside content:
  - current active repertoire selector
  - Train and Puzzles actions
- 3-column workspace:
  - Move tree / notes area
  - Board area with:
    - Stockfish mini-panel next to the board (on/off icon + eval bar)
    - annotation toolbar below board (horizontal)
    - move navigation buttons (start, previous, next, end)
  - Opening explorer area (without Stockfish header card)
  - Analysis column with move metadata and clickable NAG icon bar

## Training Session Layout

- Question, correction and summary screens take the whole window on desktop and phone: no top bar, no navigation.
- Styles: `.session-*` classes in `src/index.css`, light theme only, like `.web-shell`.
- Colors: `--session-line` (borders), `--session-tint` (notes, move chips), `--session-wrong` (played move). The right move uses `--primary`. The board arrows use the same colors (`SESSION_BRUSHES` in `Board.tsx`).

## Current Implementation Scope

- Web tokens live on `.web-shell` (no alternate web theme in settings).
- Implemented mockup-aligned global shell:
  - top bar with the main navigation
  - Today, Repertoires and Build pages rendered inside the same shell
- Implemented mockup-aligned Today, Repertoires and Build functional deltas listed above.

## Guardrails

- New web modules should consume existing CSS variables (`--bg`, `--text`, `--accent`, etc.).
- New mobile modules must not be forced to adopt the web shell.
- Keep this file updated whenever:
  - new web primitives are introduced,
  - token names change,
  - layout hierarchy is modified.
