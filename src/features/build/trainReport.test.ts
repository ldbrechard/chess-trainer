import { describe, expect, it } from 'vitest'

import type { Move } from '../../db/schema'
import { daysUntil, describeMisses, summarizeSchedule } from './trainReport'

const move = (id: string, parentId: string | null, notation: string, isMainLine = true): Move => ({
  id,
  repertoireId: 'r',
  parentId,
  fen: `fen-${id}`,
  notation,
  comment: '',
  isMainLine,
})
const MOVES = [
  move('e4', null, 'e4'),
  move('e5', 'e4', 'e5'),
  move('Nf3', 'e5', 'Nf3'),
  move('Bc4', 'e5', 'Bc4', false),
]

describe('missed positions', () => {
  it('gives the position, the move before it and the expected answer', () => {
    const [miss] = describeMisses([{ position: 'e5', playedMove: 'd4' }], MOVES, true)
    expect(miss).toMatchObject({ playedMove: 'd4', fen: 'fen-e5', depth: 2, previousMove: { id: 'e5' } })
    expect(miss!.expected.map((m) => m.id)).toEqual(['Nf3'])
  })

  it('gives every answer when second choices are trained too', () => {
    const [miss] = describeMisses([{ position: 'e5', playedMove: null }], MOVES, false)
    expect(miss!.expected.map((m) => m.id)).toEqual(['Nf3', 'Bc4'])
  })

  it('handles the starting position', () => {
    const [miss] = describeMisses([{ position: null, playedMove: 'd4' }], MOVES, true)
    expect(miss).toMatchObject({ depth: 0, previousMove: null })
    expect(miss!.fen).toMatch(/^rnbqkbnr\//)
    expect(miss!.expected.map((m) => m.id)).toEqual(['e4'])
  })
})

describe('next reviews', () => {
  const now = new Date(2026, 11, 28, 22, 30)

  it('counts calendar days, not hours', () => {
    expect(daysUntil(new Date(2026, 11, 28, 23, 59).getTime(), now)).toBe(0)
    expect(daysUntil(new Date(2026, 11, 29, 0, 5).getTime(), now)).toBe(1)
    expect(daysUntil(new Date(2027, 0, 1, 12).getTime(), now)).toBe(4)
    expect(daysUntil(new Date(2026, 11, 20).getTime(), now)).toBe(0)
  })

  it('is not shifted by a clock change', () => {
    expect(daysUntil(new Date(2027, 2, 29, 8).getTime(), new Date(2027, 2, 27, 8))).toBe(2)
    expect(daysUntil(new Date(2027, 10, 1, 8).getTime(), new Date(2027, 9, 30, 8))).toBe(2)
  })

  it('spreads the reviews over the coming days and ignores deleted positions', () => {
    const at = (day: number) => new Date(2026, 11, day, 9).getTime()
    const schedule = summarizeSchedule({
      cards: [
        { parentPositionKey: '__root__', due: at(29) },
        { parentPositionKey: 'a', due: at(31) },
        { parentPositionKey: 'b', due: at(31) },
        { parentPositionKey: 'late', due: at(20) },
        { parentPositionKey: 'far', due: new Date(2027, 1, 1).getTime() },
        { parentPositionKey: 'deleted', due: at(29) },
      ],
      trainPositions: [null, 'a', 'b', 'late', 'far'],
      streak: 3,
      now,
    })
    expect(schedule.upcoming.map((d) => d.count)).toEqual([1, 0, 2, 0, 0])
    expect(schedule.upcoming[0]!.date.getDate()).toBe(29)
    expect(schedule.dueAt.get(null)).toBe(at(29))
    expect(schedule.dueAt.has('deleted')).toBe(false)
  })
})
