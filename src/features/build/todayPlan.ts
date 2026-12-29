import { Chess } from 'chess.js'
import type { Key } from 'chessground/types'

import { decodeParentKey, isAcquired, splitFsrsQueue, summarizeMastery, type MasterySummary } from '../../db/fsrsRepo'
import type { Move, Side, StoredFsrsCard, TrainRunRecord } from '../../db/schema'
import { dayKeyFromTimestamp } from '../../db/trainStatsRepo'
import { computeMainLine, computeTrainPositionsForRepertoire, sanToMoveKeys } from './buildHelpers'
import { numberedLine } from './notation'
import { describeMisses, type ReportedMiss } from './trainReport'
import type { TrainPosition } from './trainSession'

const STUBBORN_WINDOW_DAYS = 30
const STUBBORN_MIN_MISSES = 2
const STUBBORN_MAX_SHOWN = 3
const FIRST_MOVES_SHOWN = 6

export type RepertoireInput = {
  id: string
  title: string
  description?: string
  side: Side
  /** Day of the first review: today's quota of new positions depends on it. */
  fsrsFirstDayKey: string | undefined
  moves: Move[]
  cards: StoredFsrsCard[]
}

export type RepertoireDay = {
  id: string
  title: string
  description?: string
  side: Side
  /** End of the main line, for the thumbnail. */
  fen: string
  /** « 1. e4 e5 2. Nf3 » */
  firstMoves: string
  moveCount: number
  /** Positions where it is the user's turn. */
  positions: number
  mastery: MasterySummary
  /** Positions already seen, due today. */
  reviews: number
  /** Positions to discover today. */
  discoveries: number
  /** What today's session starts with; `null` when there is nothing to do. */
  first: { fen: string; lastMove: [Key, Key] | null } | null
  /** Next day with something to do, when there is nothing today. */
  nextReview: number | null
}

/** A position missed in several recent sessions and not acquired since. */
export type StubbornPosition = { repertoireTitle: string; missCount: number; miss: ReportedMiss }

export type TodayPlan = {
  dayKey: string
  /** Consecutive days with training. */
  streak: number
  /** All of them, even without any move. */
  repertoires: RepertoireDay[]
  /** Repertoires with something to do today, in the order offered. */
  ready: RepertoireDay[]
  /** Repertoires with positions, but nothing to do today. */
  rest: RepertoireDay[]
  reviews: number
  discoveries: number
  stubborn: StubbornPosition[]
}

function firstPosition(position: TrainPosition, moves: readonly Move[]): RepertoireDay['first'] {
  const [{ fen, previousMove }] = describeMisses([{ position, playedMove: null }], moves, true)
  if (!previousMove) return { fen, lastMove: null }
  const [{ fen: fenBefore }] = describeMisses([{ position: previousMove.parentId, playedMove: null }], moves, true)
  const keys = sanToMoveKeys(fenBefore, previousMove.notation)
  return { fen, lastMove: keys ? [keys.from, keys.to] : null }
}

function planRepertoire(rep: RepertoireInput, now: Date): RepertoireDay {
  const trainPositions = computeTrainPositionsForRepertoire(rep.side, rep.moves)
  const { due, fresh } = splitFsrsQueue({ trainPositions, cards: rep.cards, firstDayKey: rep.fsrsFirstDayKey, now })
  const mastery = summarizeMastery(trainPositions, rep.cards)
  const queue = [...due, ...fresh]

  let nextReview: number | null = null
  if (queue.length === 0 && trainPositions.length > 0) {
    if (mastery.unseen > 0) {
      // Today's quota of new positions is used: there is a new one tomorrow.
      nextReview = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
    } else {
      const known = new Set(trainPositions)
      nextReview = Math.min(...rep.cards.filter((c) => known.has(decodeParentKey(c.parentPositionKey))).map((c) => c.due))
    }
  }

  const mainLine = computeMainLine(rep.moves)
  return {
    id: rep.id,
    title: rep.title,
    description: rep.description,
    side: rep.side,
    fen: mainLine.at(-1)?.fen ?? new Chess().fen(),
    firstMoves: numberedLine(mainLine.slice(0, FIRST_MOVES_SHOWN).map(({ notation }) => ({ notation }))),
    moveCount: rep.moves.length,
    positions: trainPositions.length,
    mastery,
    reviews: due.length,
    discoveries: fresh.length,
    first: queue.length > 0 ? firstPosition(queue[0]!, rep.moves) : null,
    nextReview,
  }
}

/** Counts the sessions where the position was missed on the first attempt. */
export function findStubbornPositions(
  repertoires: readonly RepertoireInput[],
  runs: readonly TrainRunRecord[],
  now: Date,
): StubbornPosition[] {
  const since = now.getTime() - STUBBORN_WINDOW_DAYS * 86400000
  const out: StubbornPosition[] = []
  for (const rep of repertoires) {
    const missCounts = new Map<TrainPosition, number>()
    for (const run of runs) {
      if (run.repertoireId !== rep.id || run.endedAt < since) continue
      for (const { positionId } of run.misses ?? []) {
        missCounts.set(positionId, (missCounts.get(positionId) ?? 0) + 1)
      }
    }
    const acquired = new Set(rep.cards.filter(isAcquired).map((c) => decodeParentKey(c.parentPositionKey)))
    const stubborn = [...missCounts].filter(([position, n]) => n >= STUBBORN_MIN_MISSES && !acquired.has(position))
    const described = describeMisses(
      stubborn.map(([position]) => ({ position, playedMove: null })),
      rep.moves,
      true,
    )
    described.forEach((miss, i) => {
      // Without an answer, the position was deleted from the repertoire since.
      if (miss.expected.length > 0) out.push({ repertoireTitle: rep.title, missCount: stubborn[i]![1], miss })
    })
  }
  return out.sort((a, b) => b.missCount - a.missCount).slice(0, STUBBORN_MAX_SHOWN)
}

/** `repertoires`: the most recently trained first. It decides between those with as many reviews. */
export function buildTodayPlan({
  repertoires,
  runs,
  streak,
  now,
}: {
  repertoires: readonly RepertoireInput[]
  runs: readonly TrainRunRecord[]
  streak: number
  now: Date
}): TodayPlan {
  const all = repertoires.map((rep) => planRepertoire(rep, now))
  const days = all.filter((day) => day.positions > 0)
  const ready = days.filter((day) => day.first != null).sort((a, b) => b.reviews - a.reviews)
  return {
    dayKey: dayKeyFromTimestamp(now.getTime()),
    streak,
    repertoires: all,
    ready,
    rest: days.filter((day) => day.first == null),
    reviews: ready.reduce((sum, day) => sum + day.reviews, 0),
    discoveries: ready.reduce((sum, day) => sum + day.discoveries, 0),
    stubborn: findStubbornPositions(repertoires, runs, now),
  }
}
