import type { Move } from '../../db/schema'
import type { TrainRunKind } from './buildTypes'

/** Id of the move that leads to the position; `null` is the starting position. */
export type TrainPosition = string | null
export type TrainRating = 'good' | 'again'

/**
 * One training session. Every position is asked once (`fresh`), and comes back at the end (`retry`)
 * until it is played without help. Only the first attempt counts for the summary and for FSRS.
 */
export type TrainSession = {
  kind: TrainRunKind
  scopeRootId: string | null
  positions: readonly TrainPosition[]
  fresh: readonly TrainPosition[]
  retry: readonly TrainPosition[]
  firstTry: ReadonlyMap<TrainPosition, TrainRating>
  /** First wrong move (SAN) played on each position. A position missed because of a hint has none. */
  wrongMoves: ReadonlyMap<TrainPosition, string>
  /**
   * Position being played after a hint or a mistake. `wrongMove` is the last wrong move (SAN): once there is one,
   * the right move is shown on the board.
   */
  helped: { position: TrainPosition; wrongMove: string | null } | null
}

/** A position that was not known on the first attempt; `playedMove` is `null` when only a hint was used. */
export type TrainMiss = { position: TrainPosition; playedMove: string | null }

/** `rating` is set only when this step was the first attempt at the position. */
export type TrainStep = { session: TrainSession; rating: TrainRating | null }

type MovesById = ReadonlyMap<string, Pick<Move, 'parentId'>>

export function createTrainSession(
  kind: TrainRunKind,
  positions: readonly TrainPosition[],
  scopeRootId: string | null = null,
): TrainSession {
  const unique = [...new Set(positions)]
  return {
    kind,
    scopeRootId,
    positions: unique,
    fresh: unique,
    retry: [],
    firstTry: new Map(),
    wrongMoves: new Map(),
    helped: null,
  }
}

function rateFirstTry(session: TrainSession, position: TrainPosition, rating: TrainRating): TrainStep {
  if (session.firstTry.has(position) || !session.positions.includes(position)) return { session, rating: null }
  return {
    session: { ...session, firstTry: new Map(session.firstTry).set(position, rating) },
    rating,
  }
}

/** A wrong move was played (`wrongMove`, in SAN) or a hint was used (`null`). */
export function helpPosition(session: TrainSession, position: TrainPosition, wrongMove: string | null): TrainStep {
  const step = rateFirstTry(session, position, 'again')
  const previous = session.helped?.position === position ? session.helped.wrongMove : null
  const wrongMoves =
    wrongMove != null && !session.wrongMoves.has(position)
      ? new Map(session.wrongMoves).set(position, wrongMove)
      : session.wrongMoves
  return {
    ...step,
    session: { ...step.session, wrongMoves, helped: { position, wrongMove: wrongMove ?? previous } },
  }
}

/** Still to be played in this session: with help, it will be asked again at the end. */
export function isPending(session: TrainSession, position: TrainPosition): boolean {
  return session.fresh.includes(position) || session.retry.includes(position)
}

/** The right move was played. With help, the position goes to the end of the list instead of leaving it. */
export function completePosition(session: TrainSession, position: TrainPosition): TrainStep {
  const step = rateFirstTry(session, position, 'good')
  const comesBack = isPending(session, position) && session.helped?.position === position
  const retry = session.retry.filter((p) => p !== position)
  return {
    ...step,
    session: {
      ...step.session,
      fresh: session.fresh.filter((p) => p !== position),
      retry: comesBack ? [...retry, position] : retry,
      helped: null,
    },
  }
}

/** Drops the positions deleted from the repertoire while the session was suspended. */
export function keepExistingPositions(session: TrainSession, existing: readonly TrainPosition[]): TrainSession {
  const valid = new Set(existing)
  const keep = (p: TrainPosition) => valid.has(p)
  return {
    ...session,
    positions: session.positions.filter(keep),
    fresh: session.fresh.filter(keep),
    retry: session.retry.filter(keep),
    firstTry: new Map([...session.firstTry].filter(([p]) => keep(p))),
    wrongMoves: new Map([...session.wrongMoves].filter(([p]) => keep(p))),
    helped: session.helped && keep(session.helped.position) ? session.helped : null,
  }
}

export function remainingCount(session: TrainSession): number {
  return session.fresh.length + session.retry.length
}

export function summarizeTrainSession(session: TrainSession): {
  total: number
  passed: number
  failed: number
  misses: TrainMiss[]
} {
  const misses = session.positions
    .filter((p) => session.firstTry.get(p) === 'again')
    .map((position) => ({ position, playedMove: session.wrongMoves.get(position) ?? null }))
  const passed = session.positions.filter((p) => session.firstTry.get(p) === 'good').length
  return { total: session.positions.length, passed, failed: misses.length, misses }
}

/** Full repertoire and variation runs follow the lines, then replay the missed positions one by one. */
export function followsLines(session: TrainSession): boolean {
  return (session.kind === 'full' || session.kind === 'selection') && session.fresh.length > 0
}

/** Next position when positions are asked one by one; `undefined` when the session is over. */
export function nextQueuedPosition(session: TrainSession): TrainPosition | undefined {
  return session.fresh.length > 0 ? session.fresh[0] : session.retry[0]
}

/** From the position up to the first move of the game. */
function ancestry(position: TrainPosition, movesById: MovesById): string[] {
  const out: string[] = []
  let cursor = position
  while (cursor != null) {
    out.push(cursor)
    cursor = movesById.get(cursor)?.parentId ?? null
  }
  return out
}

/** Moves that lead to a position not asked yet: the only ones worth playing for the opponent. */
export function openMoveIds(session: TrainSession, movesById: MovesById): Set<string> {
  const out = new Set<string>()
  for (const position of session.fresh) {
    for (const id of ancestry(position, movesById)) out.add(id)
  }
  return out
}

/** At the end of a line: the closest position not asked yet, sharing as many moves as possible with `path`. */
export function nextLinePosition(
  session: TrainSession,
  path: readonly string[],
  movesById: MovesById,
): TrainPosition | undefined {
  const onPath = new Set(path)
  let best: { position: TrainPosition; shared: number; depth: number } | undefined
  for (const position of session.fresh) {
    const ids = ancestry(position, movesById)
    const shared = ids.filter((id) => onPath.has(id)).length
    const depth = ids.length
    if (!best || shared > best.shared || (shared === best.shared && depth < best.depth)) {
      best = { position, shared, depth }
    }
  }
  return best?.position
}
