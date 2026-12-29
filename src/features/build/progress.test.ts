import { describe, expect, it } from 'vitest'

import type { Move, StoredFsrsCard, TrainRunRecord } from '../../db/schema'
import { scaleStep, summarizeProgress } from './progress'
import { buildTodayPlan, type RepertoireInput } from './todayPlan'

const now = new Date(2026, 11, 29, 10)
const inDays = (n: number) => new Date(2026, 11, 29 + n, 9).getTime()

const card = (position: string, due: number, scheduled_days: number): StoredFsrsCard => ({
  id: position,
  repertoireId: 'r',
  parentPositionKey: position,
  due,
  scheduled_days,
  stability: 1,
  difficulty: 1,
  elapsed_days: 0,
  reps: 2,
  lapses: 0,
  state: 2,
  learning_steps: 0,
})

const run = (day: number, totalPositions: number, failed: number): TrainRunRecord => ({
  id: String(day),
  repertoireId: 'r',
  endedAt: inDays(day),
  dayKey: `2026-12-${29 + day}`,
  kind: 'fsrs',
  scopeRootMoveId: null,
  totalPositions,
  passed: 0,
  failed,
  movesPlayed: 10,
})

/** Black answers four first moves: four positions. */
const moves = ['e4', 'd4', 'c4', 'Nf3'].flatMap((san): Move[] => [
  { id: san, repertoireId: 'r', parentId: null, fen: `8/8/8/8/8/8/8/K1k5 b - - 0 1`, notation: san, comment: '' },
  { id: `${san}-reply`, repertoireId: 'r', parentId: san, fen: '8/8/8/8/8/8/8/K1k5 w - - 0 2', notation: 'x', comment: '' },
])

const repertoires: RepertoireInput[] = [
  {
    id: 'r',
    title: 'R',
    side: 'black',
    moves,
    cards: [card('e4', inDays(-2), 3), card('d4', inDays(2), 5), card('c4', inDays(40), 40)],
    fsrsFirstDayKey: '2026-12-01',
  },
  { id: 'empty', title: 'E', side: 'white', moves: [], cards: [], fsrsFirstDayKey: undefined },
]

describe('summarizeProgress', () => {
  const runs = [run(-1, 10, 1), run(-3, 10, 5)]
  const plan = buildTodayPlan({ repertoires, runs, streak: 0, now })
  const progress = summarizeProgress({ plan, repertoires, runs, now })

  it('adds up the positions of every repertoire', () => {
    expect(progress).toMatchObject({ positions: 4, acquired: 1, learning: 2, unseen: 1 })
  })

  it('averages the sessions and counts the moves of each day', () => {
    expect(progress.firstTry).toBeCloseTo(0.7)
    expect(progress.history).toHaveLength(21)
    expect(progress.history.slice(-4).map((d) => d.moves)).toEqual([10, 0, 10, 0])
  })

  it('plans today, late reviews and new positions included, then the next five days', () => {
    expect(progress.upcoming.map((d) => d.count)).toEqual([2, 0, 1, 0, 0, 0])
    expect(progress.upcoming[2]!.date.getDate()).toBe(31)
  })
})

describe('scaleStep', () => {
  it('gives round values', () => {
    expect([0, 1, 3, 9, 20, 35, 41, 230].map(scaleStep)).toEqual([1, 1, 2, 5, 10, 20, 50, 200])
  })
})
