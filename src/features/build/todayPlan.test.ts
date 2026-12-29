import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'

import { reviewedCard, splitFsrsQueue } from '../../db/fsrsRepo'
import type { Move, Side, StoredFsrsCard, TrainRunRecord } from '../../db/schema'
import { buildTodayPlan, findStubbornPositions, type RepertoireInput } from './todayPlan'

const DAY = 86_400_000
const now = new Date(2026, 11, 29, 10)
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY)

/** One line; the id of each move is the repertoire id and its rank: `it1`, `it2`… */
function line(rep: string, sans: string): Move[] {
  const c = new Chess()
  return sans.split(' ').map((san, i) => {
    c.move(san)
    return {
      id: `${rep}${i + 1}`,
      repertoireId: rep,
      parentId: i === 0 ? null : `${rep}${i}`,
      fen: c.fen(),
      notation: san,
      comment: '',
      isMainLine: true,
    }
  })
}

const repertoire = (id: string, side: Side, sans: string, more: Partial<RepertoireInput> = {}): RepertoireInput => ({
  id,
  title: id.toUpperCase(),
  side,
  moves: sans ? line(id, sans) : [],
  cards: [],
  fsrsFirstDayKey: undefined,
  ...more,
})

function card(rep: string, position: string | null, grades: string, start: Date): StoredFsrsCard {
  let row: StoredFsrsCard | undefined
  let at = start
  for (const g of grades) {
    row = reviewedCard(rep, position, row, g === 'g' ? 'good' : 'again', at)
    at = new Date(row.due)
  }
  return row!
}

const run = (rep: string, endedAt: Date, positions: Array<string | null>): TrainRunRecord => ({
  id: `${rep}-${endedAt.getTime()}`,
  repertoireId: rep,
  endedAt: endedAt.getTime(),
  dayKey: '',
  kind: 'fsrs',
  scopeRootMoveId: null,
  totalPositions: 5,
  passed: 0,
  failed: positions.length,
  movesPlayed: 5,
  misses: positions.map((positionId) => ({ positionId, playedMove: null })),
})

const plan = (repertoires: RepertoireInput[], runs: TrainRunRecord[] = []) =>
  buildTodayPlan({ repertoires, runs, streak: 0, now })

describe('today', () => {
  it('adds up the reviews and the new positions of every repertoire', () => {
    const it4 = repertoire('it', 'white', 'e4 e5 Nf3 Nc6 Bc4 Bc5', {
      cards: [card('it', null, 'a', daysAgo(2)), card('it', 'it2', 'g', now)],
      fsrsFirstDayKey: '2026-12-27',
    })
    const today = plan([repertoire('ck', 'black', 'e4 c6 d4 d5'), it4])
    expect(today).toMatchObject({ reviews: 1, discoveries: 3 })
    expect(today.ready.map((d) => [d.id, d.reviews, d.discoveries])).toEqual([
      ['it', 1, 1],
      ['ck', 0, 2],
    ])
  })

  it('shows the position the session starts with, and the move that leads to it', () => {
    const [day] = plan([
      repertoire('ck', 'black', 'e4 c6 d4 d5', {
        cards: [card('ck', 'ck1', 'g', now), card('ck', 'ck3', 'a', daysAgo(3))],
        fsrsFirstDayKey: '2026-12-26',
      }),
    ]).ready
    expect(day!.first!.lastMove).toEqual(['d2', 'd4'])
    expect(day!.first!.fen.split(' ')[1]).toBe('b')
    expect(day!.firstMoves).toBe('1. e4 c6 2. d4 d5')
  })

  it('has no last move on the starting position', () => {
    expect(plan([repertoire('it', 'white', 'e4')]).ready[0]!.first).toMatchObject({ lastMove: null })
  })

  it('leaves out repertoires without any position to play, but counts them', () => {
    const today = plan([repertoire('a', 'white', ''), repertoire('b', 'black', 'e4')])
    expect(today).toMatchObject({ ready: [], rest: [] })
    expect(today.repertoires.map((d) => [d.id, d.moveCount, d.positions])).toEqual([
      ['a', 0, 0],
      ['b', 1, 0],
    ])
  })

  it('announces the next review when everything is done', () => {
    const done = card('it', null, 'g', now)
    const [day] = plan([repertoire('it', 'white', 'e4 e5', { cards: [done], fsrsFirstDayKey: '2026-12-29' })]).rest
    expect(day!.nextReview).toBe(done.due)
  })

  it('announces tomorrow when only new positions are left', () => {
    const sans = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O'
    const cards = [null, 'it2', 'it4', 'it6', 'it8'].map((p) => card('it', p, 'g', now))
    const [day] = plan([repertoire('it', 'white', sans, { cards, fsrsFirstDayKey: '2026-12-29' })]).rest
    expect(day!.mastery.unseen).toBe(1)
    expect(new Date(day!.nextReview!).getDate()).toBe(30)
  })
})

describe('order of new positions', () => {
  const trainPositions = Array.from({ length: 30 }, (_, i) => `p${i}`)
  const fresh = (cards: StoredFsrsCard[], at: Date) =>
    splitFsrsQueue({ trainPositions, cards, firstDayKey: '2026-12-29', now: at }).fresh

  it('stays the same all day, also after some of them are played', () => {
    const morning = fresh([], now)
    expect(fresh([], new Date(2026, 11, 29, 22))).toEqual(morning)
    expect(fresh([card('r', morning[0]!, 'g', now)], now)).toEqual(morning.slice(1))
  })

  it('is mixed, and changes from one day to the next', () => {
    expect(fresh([], now)).not.toEqual(trainPositions.slice(0, 5))
    expect(fresh([], now)).not.toEqual(fresh([], daysAgo(-1)).slice(0, 5))
  })
})

describe('stubborn positions', () => {
  const sans = 'e4 e5 Nf3 Nc6 Bc4 Bc5'

  it('lists the positions missed in several recent sessions, the most missed first', () => {
    const runs = [
      run('it', daysAgo(1), ['it2', 'it4']),
      run('it', daysAgo(5), ['it2', 'it4', null]),
      run('it', daysAgo(9), ['it4']),
      run('it', daysAgo(40), ['it2', null]),
    ]
    const found = findStubbornPositions([repertoire('it', 'white', sans)], runs, now)
    expect(found.map((s) => [s.miss.position, s.missCount])).toEqual([
      ['it4', 3],
      ['it2', 2],
    ])
    expect(found[0]).toMatchObject({ repertoireTitle: 'IT', miss: { depth: 4, expected: [{ notation: 'Bc4' }] } })
  })

  it('drops a position once acquired, or deleted from the repertoire', () => {
    const runs = [run('it', daysAgo(1), ['it2', 'gone']), run('it', daysAgo(2), ['it2', 'gone'])]
    const cards = [card('it', 'it2', 'ggg', daysAgo(20))]
    expect(findStubbornPositions([repertoire('it', 'white', sans, { cards })], runs, now)).toEqual([])
  })

  it('ignores sessions saved before misses were recorded', () => {
    const old = { ...run('it', daysAgo(1), []), misses: undefined }
    expect(findStubbornPositions([repertoire('it', 'white', sans)], [old, old], now)).toEqual([])
  })
})
