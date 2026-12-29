import { Chess } from 'chess.js'
import type { Key } from 'chessground/types'

import { playUci, uciToMoveKeys, type PuzzlePrepared } from '../../lib/puzzleUtils'

export type PuzzleResult = 'pass' | 'fail'

export type PuzzleSession = {
  queue: PuzzlePrepared[]
  /** Puzzle on screen; `queue.length` once the series is over. */
  index: number
  /** Next puzzle never seen: where « next puzzle » goes after an old one was opened again. */
  frontier: number
  /** By index. A puzzle missed once stays missed. */
  results: Record<number, PuzzleResult>
  fen: string
  /** Moves of the solution already on the board. */
  step: number
  phase: 'ask' | 'wrong' | 'shown' | 'done'
  /** SAN of the last wrong move. */
  wrongMove: string | null
  lastMove: [Key, Key] | null
}

function openPuzzle(session: Omit<PuzzleSession, 'fen' | 'step' | 'phase' | 'wrongMove' | 'lastMove'>): PuzzleSession {
  const puzzle = session.queue[session.index]
  return {
    ...session,
    fen: puzzle?.presentedFen ?? new Chess().fen(),
    step: 0,
    phase: 'ask',
    wrongMove: null,
    lastMove: puzzle?.lastMove ?? null,
  }
}

export function createPuzzleSession(queue: PuzzlePrepared[]): PuzzleSession {
  return openPuzzle({ queue, index: 0, frontier: 0, results: {} })
}

export function currentPuzzle(session: PuzzleSession): PuzzlePrepared | null {
  return session.queue[session.index] ?? null
}

function withResult(session: PuzzleSession, result: PuzzleResult): PuzzleSession {
  if (session.results[session.index]) return session
  return { ...session, results: { ...session.results, [session.index]: result } }
}

function keysOf(uci: string): [Key, Key] | null {
  const keys = uciToMoveKeys(uci)
  return keys ? [keys.from, keys.to] : null
}

/** `accepted` is false for a wrong move: the board takes it back. */
export function playPuzzleMove(session: PuzzleSession, from: Key, to: Key): { session: PuzzleSession; accepted: boolean } {
  const puzzle = currentPuzzle(session)
  const expected = puzzle?.solutionUci[session.step]
  if (!puzzle || !expected || session.phase === 'done') return { session, accepted: false }

  const chess = new Chess(session.fen)
  const isExpected = expected.slice(0, 4) === `${from}${to}`
  // The board has no choice of promotion piece: the right squares are enough.
  const played = playUci(chess, isExpected ? expected : `${from}${to}q`)
  if (!played) return { session, accepted: false }
  if (!isExpected && !chess.isCheckmate()) {
    return { session: { ...withResult(session, 'fail'), phase: 'wrong', wrongMove: played.san }, accepted: false }
  }

  // Any mate solves the puzzle, even if the solution gives another one.
  const reply = isExpected ? puzzle.solutionUci[session.step + 1] : undefined
  if (reply) playUci(chess, reply)
  const next: PuzzleSession = {
    ...session,
    fen: chess.fen(),
    step: session.step + (reply ? 2 : 1),
    phase: 'ask',
    wrongMove: null,
    lastMove: reply ? keysOf(reply) : [from, to],
  }
  const solved = !isExpected || next.step >= puzzle.solutionUci.length
  return { session: solved ? { ...withResult(next, 'pass'), phase: 'done' } : next, accepted: true }
}

/** Shows the next move of the solution: the puzzle counts as missed. */
export function revealPuzzleMove(session: PuzzleSession): PuzzleSession {
  return { ...withResult(session, 'fail'), phase: 'shown', wrongMove: null }
}

/** Leaving a puzzle without solving it counts as a miss. */
export function nextPuzzle(session: PuzzleSession): PuzzleSession {
  const { queue, results, frontier } = withResult(session, 'fail')
  const next = Math.max(frontier, session.index + 1)
  return openPuzzle({ queue, results, index: next, frontier: next })
}

export function goToPuzzle(session: PuzzleSession, index: number): PuzzleSession {
  return openPuzzle({ ...session, index })
}
