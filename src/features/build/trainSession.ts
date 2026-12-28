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
  /** Position being played after a hint or a mistake; `answerShown` once the right move is on the board. */
  helped: { position: TrainPosition; answerShown: boolean } | null
}

/** `rating` is set only when this step was the first attempt at the position. */
export type TrainStep = { session: TrainSession; rating: TrainRating | null }

type MovesById = ReadonlyMap<string, Pick<Move, 'parentId'>>

export function createTrainSession(
  kind: TrainRunKind,
  positions: readonly TrainPosition[],
  scopeRootId: string | null = null,
): TrainSession {
  const unique = [...new Set(positions)]
  return { kind, scopeRootId, positions: unique, fresh: unique, retry: [], firstTry: new Map(), helped: null }
}

function rateFirstTry(session: TrainSession, position: TrainPosition, rating: TrainRating): TrainStep {
  if (session.firstTry.has(position) || !session.positions.includes(position)) return { session, rating: null }
  return {
    session: { ...session, firstTry: new Map(session.firstTry).set(position, rating) },
    rating,
  }
}

/** A hint was used (`answerShown: false`) or a wrong move was played (`answerShown: true`). */
export function helpPosition(session: TrainSession, position: TrainPosition, answerShown: boolean): TrainStep {
  const step = rateFirstTry(session, position, 'again')
  const alreadyShown = session.helped?.position === position && session.helped.answerShown
  return {
    ...step,
    session: { ...step.session, helped: { position, answerShown: answerShown || alreadyShown } },
  }
}

/** The right move was played. With help, the position goes to the end of the list instead of leaving it. */
export function completePosition(session: TrainSession, position: TrainPosition): TrainStep {
  const step = rateFirstTry(session, position, 'good')
  const wasPending = session.fresh.includes(position) || session.retry.includes(position)
  const comesBack = wasPending && session.helped?.position === position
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
  failedPositions: TrainPosition[]
} {
  const failedPositions = session.positions.filter((p) => session.firstTry.get(p) === 'again')
  const passed = session.positions.filter((p) => session.firstTry.get(p) === 'good').length
  return { total: session.positions.length, passed, failed: failedPositions.length, failedPositions }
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
