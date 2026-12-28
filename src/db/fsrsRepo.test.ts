import { describe, expect, it } from 'vitest'

import { decodeParentKey, encodeParentKey, pickFsrsQueue, reviewedCard, summarizeMastery } from './fsrsRepo'
import type { StoredFsrsCard } from './schema'

const DAY = 86_400_000
const now = new Date(2026, 11, 28, 10, 0, 0)
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY)
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)

/** Card after a series of reviews, each one played on the day it was due (`g` = good, `a` = again). */
function card(position: string | null, grades: string, start: Date): StoredFsrsCard {
  let row: StoredFsrsCard | undefined
  let at = start
  for (const g of grades) {
    row = reviewedCard('r1', position, row, g === 'g' ? 'good' : 'again', at)
    at = new Date(row.due)
  }
  return row!
}

describe('FSRS parent keys', () => {
  it('encodes and decodes root and nested parents', () => {
    expect(encodeParentKey(null)).toBe('__root__')
    expect(decodeParentKey('__root__')).toBeNull()
    expect(encodeParentKey('abc')).toBe('abc')
    expect(decodeParentKey('abc')).toBe('abc')
  })
})

describe('daily queue', () => {
  it('offers 5 new positions on the first day', () => {
    expect(pickFsrsQueue({ trainPositions: ids(20), cards: [], firstDayKey: undefined, now })).toHaveLength(5)
  })

  it('deducts the new positions already seen today, missed ones included', () => {
    const cards = [card('p0', 'g', now), card('p1', 'a', now), card('p2', 'g', now)]
    const queue = pickFsrsQueue({ trainPositions: ids(20), cards, firstDayKey: '2026-12-28', now })
    expect(queue).toHaveLength(2)
    expect(queue).not.toContain('p0')
  })

  it('offers nothing new once the quota is used, however many times it is asked', () => {
    const cards = ids(5).map((p) => card(p, 'g', now))
    expect(pickFsrsQueue({ trainPositions: ids(20), cards, firstDayKey: '2026-12-28', now })).toEqual([])
  })

  it('gives a new quota the next day, one position larger', () => {
    const cards = ids(5).map((p) => card(p, 'g', daysAgo(1)))
    expect(pickFsrsQueue({ trainPositions: ids(20), cards, firstDayKey: '2026-12-27', now })).toHaveLength(6)
  })

  it('puts due positions first, the oldest one leading, and does not count them as new', () => {
    const cards = [card('p0', 'a', daysAgo(1)), card(null, 'a', daysAgo(3)), card('p1', 'g', now)]
    const queue = pickFsrsQueue({ trainPositions: [null, ...ids(20)], cards, firstDayKey: '2026-12-28', now })
    expect(queue.slice(0, 2)).toEqual([null, 'p0'])
    expect(queue).toHaveLength(2 + 4)
  })
})

describe('review', () => {
  it('schedules a missed position sooner than a known one', () => {
    const known = reviewedCard('r1', 'a', undefined, 'good', now)
    const missed = reviewedCard('r1', 'a', undefined, 'again', now)
    expect(missed.scheduled_days).toBe(1)
    expect(known.scheduled_days).toBeGreaterThan(missed.scheduled_days)
    expect(missed.reps).toBe(1)
  })
})

describe('mastery', () => {
  it('separates acquired, being learned and unseen positions', () => {
    const cards = [card('p0', 'ggg', daysAgo(20)), card('p1', 'g', now), card('p2', 'ggga', daysAgo(80))]
    expect(summarizeMastery(ids(4), cards)).toEqual({ acquired: 1, learning: 2, unseen: 1, percent: 25 })
  })

  it('is 0 % for positions only seen once, and for an empty repertoire', () => {
    expect(summarizeMastery(ids(2), ids(2).map((p) => card(p, 'g', now))).percent).toBe(0)
    expect(summarizeMastery([], []).percent).toBe(0)
  })
})
