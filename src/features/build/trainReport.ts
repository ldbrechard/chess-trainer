import { Chess } from 'chess.js'

import type { Move, Side, StoredFsrsCard } from '../../db/schema'
import { decodeParentKey } from '../../db/fsrsRepo'
import { expectedTrainReplies } from './buildHelpers'
import type { TrainMiss, TrainPosition } from './trainSession'

/** A missed position with what the end screen needs to draw it. */
export type ReportedMiss = TrainMiss & {
  fen: string
  /** Moves played before the position. */
  depth: number
  previousMove: Move | null
  expected: Move[]
}

export type UpcomingDay = { date: Date; count: number }

/** Read from the database once the last answer is saved: the end screen opens without waiting for it. */
export type TrainSchedule = {
  /** Consecutive days with training, today included. */
  streak: number
  /** Next review of each position, as a timestamp. */
  dueAt: ReadonlyMap<TrainPosition, number>
  upcoming: UpcomingDay[]
}

export type TrainReport = {
  title: string
  side: Side
  total: number
  passed: number
  misses: ReportedMiss[]
  schedule: TrainSchedule | null
}

export function describeMisses(
  misses: readonly TrainMiss[],
  moves: readonly Move[],
  mainLineOnly: boolean,
): ReportedMiss[] {
  const byId = new Map(moves.map((m) => [m.id, m]))
  return misses.map((miss) => {
    const previousMove = miss.position == null ? null : (byId.get(miss.position) ?? null)
    let depth = 0
    for (let m = previousMove; m; m = m.parentId == null ? null : (byId.get(m.parentId) ?? null)) depth += 1
    return {
      ...miss,
      fen: previousMove?.fen ?? new Chess().fen(),
      depth,
      previousMove,
      expected: expectedTrainReplies(
        moves.filter((m) => (m.parentId ?? null) === miss.position),
        mainLineOnly,
      ),
    }
  })
}

function startOfDay(ts: number): Date {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d
}

/** Calendar days between today and the timestamp: 0 for today (or earlier), 1 for tomorrow. */
export function daysUntil(ts: number, now: Date): number {
  // Rounded: a day lasts 23 or 25 hours when the clock changes.
  const days = Math.round((startOfDay(ts).getTime() - startOfDay(now.getTime()).getTime()) / 86400000)
  return Math.max(0, days)
}

export function summarizeSchedule({
  cards,
  trainPositions,
  streak,
  now,
  days = 5,
}: {
  cards: readonly Pick<StoredFsrsCard, 'parentPositionKey' | 'due'>[]
  trainPositions: readonly TrainPosition[]
  streak: number
  now: Date
  days?: number
}): TrainSchedule {
  const inRepertoire = new Set(trainPositions)
  const dueAt = new Map<TrainPosition, number>()
  const upcoming = Array.from({ length: days }, (_, i): UpcomingDay => {
    const date = startOfDay(now.getTime())
    date.setDate(date.getDate() + i + 1)
    return { date, count: 0 }
  })
  for (const card of cards) {
    const position = decodeParentKey(card.parentPositionKey)
    if (!inRepertoire.has(position)) continue
    dueAt.set(position, card.due)
    const day = upcoming[daysUntil(card.due, now) - 1]
    if (day) day.count += 1
  }
  return { streak, dueAt, upcoming }
}
