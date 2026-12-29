import { describe, expect, it } from 'vitest'

import type { TrainRunKind } from './buildTypes'
import {
  completePosition,
  createTrainSession,
  followsLines,
  helpPosition,
  keepExistingPositions,
  nextLinePosition,
  nextQueuedPosition,
  openMoveIds,
  remainingCount,
  summarizeTrainSession,
  type TrainPosition,
  type TrainSession,
} from './trainSession'

const good = (s: TrainSession, p: TrainPosition) => completePosition(s, p).session
const miss = (s: TrainSession, p: TrainPosition, played = 'h3') => helpPosition(s, p, played).session
const hint = (s: TrainSession, p: TrainPosition) => helpPosition(s, p, null).session

describe('queue', () => {
  it('asks each position once, in order, and ends when the list is empty', () => {
    let s = createTrainSession('random', ['a', null, 'a', 'b'])
    expect(s.positions).toEqual(['a', null, 'b'])
    const asked: Array<TrainPosition> = []
    while (remainingCount(s) > 0) {
      const p = nextQueuedPosition(s)!
      asked.push(p)
      s = good(s, p)
    }
    expect(asked).toEqual(['a', null, 'b'])
    expect(nextQueuedPosition(s)).toBeUndefined()
    expect(summarizeTrainSession(s)).toEqual({ total: 3, passed: 3, failed: 0, misses: [] })
  })
})

describe('mistake', () => {
  it('stays on the position with the answer shown until the right move is played', () => {
    const s = miss(createTrainSession('fsrs', ['a', 'b']), 'a')
    expect(s.helped).toEqual({ position: 'a', wrongMove: 'h3' })
    expect(nextQueuedPosition(s)).toBe('a')
    expect(remainingCount(s)).toBe(2)
  })

  it('brings the position back at the end of the session', () => {
    let s = good(miss(createTrainSession('fsrs', ['a', 'b']), 'a'), 'a')
    expect(s.helped).toBeNull()
    expect(nextQueuedPosition(s)).toBe('b')
    s = good(s, 'b')
    expect(nextQueuedPosition(s)).toBe('a')
    expect(remainingCount(s)).toBe(1)
    s = good(s, 'a')
    expect(remainingCount(s)).toBe(0)
  })

  it('keeps bringing it back while it is missed again', () => {
    let s = good(miss(createTrainSession('random', ['a']), 'a'), 'a')
    s = good(miss(s, 'a'), 'a')
    expect(remainingCount(s)).toBe(1)
    expect(remainingCount(good(s, 'a'))).toBe(0)
  })

  it('counts and rates only the first attempt', () => {
    const start = createTrainSession('fsrs', ['a', 'b', 'c'])
    const first = helpPosition(start, 'a', 'h3')
    expect(first.rating).toBe('again')
    expect(helpPosition(first.session, 'a', 'h4').rating).toBeNull()
    const corrected = completePosition(first.session, 'a')
    expect(corrected.rating).toBeNull()
    const b = completePosition(corrected.session, 'b')
    expect(b.rating).toBe('good')
    const replayed = completePosition(good(b.session, 'c'), 'a')
    expect(replayed.rating).toBeNull()
    expect(summarizeTrainSession(replayed.session)).toEqual({
      total: 3,
      passed: 2,
      failed: 1,
      misses: [{ position: 'a', playedMove: 'h3' }],
    })
  })
})

describe('wrong move', () => {
  it('shows the last one, and keeps the first one for the summary', () => {
    let s = miss(miss(createTrainSession('fsrs', ['a', 'b']), 'a', 'h3'), 'a', 'h4')
    expect(s.helped).toEqual({ position: 'a', wrongMove: 'h4' })
    s = good(good(s, 'a'), 'b')
    s = good(miss(s, 'a', 'g4'), 'a')
    expect(summarizeTrainSession(s).misses).toEqual([{ position: 'a', playedMove: 'h3' }])
  })

  it('is kept when it comes after a hint', () => {
    const s = miss(hint(createTrainSession('fsrs', ['a']), 'a'), 'a', 'h3')
    expect(summarizeTrainSession(s).misses).toEqual([{ position: 'a', playedMove: 'h3' }])
  })
})

describe('hint', () => {
  it('rates the position "again" as soon as it is used, and brings it back', () => {
    const step = helpPosition(createTrainSession('fsrs', ['a']), 'a', null)
    expect(step.rating).toBe('again')
    expect(step.session.helped).toEqual({ position: 'a', wrongMove: null })
    const played = completePosition(step.session, 'a')
    expect(played.rating).toBeNull()
    expect(remainingCount(played.session)).toBe(1)
    expect(summarizeTrainSession(played.session)).toMatchObject({
      passed: 0,
      failed: 1,
      misses: [{ position: 'a', playedMove: null }],
    })
  })

  it('does not hide an answer already shown', () => {
    const s = hint(miss(createTrainSession('fsrs', ['a']), 'a'), 'a')
    expect(s.helped?.wrongMove).toBe('h3')
  })
})

describe('suspended session', () => {
  it('forgets positions deleted in the meantime', () => {
    let s = createTrainSession('fsrs', ['a', 'b', 'c'])
    s = miss(good(miss(s, 'a'), 'a'), 'b')
    s = keepExistingPositions(s, ['c'])
    expect(remainingCount(s)).toBe(1)
    expect(s.helped).toBeNull()
    expect(summarizeTrainSession(good(s, 'c'))).toMatchObject({ total: 1, passed: 1, failed: 0 })
  })
})

/**
 * White repertoire with a second choice for White (1. d4) and two Black replies to 1. e4.
 * White is to move at: start, e5, c5, d5, Nc6.
 */
const TREE: Record<string, string | null> = {
  e4: null,
  e5: 'e4',
  Nf3: 'e5',
  Nc6: 'Nf3',
  Bb5: 'Nc6',
  c5: 'e4',
  c3: 'c5',
  d4: null,
  d5: 'd4',
  c4: 'd5',
}
const movesById = new Map(Object.entries(TREE).map(([id, parentId]) => [id, { parentId }]))
const MAIN: Array<[TrainPosition, string]> = [
  [null, 'e4'],
  ['e5', 'Nf3'],
  ['Nc6', 'Bb5'],
  ['c5', 'c3'],
  ['d5', 'c4'],
]
const mainReply = new Map(MAIN)
const pathTo = (id: TrainPosition): string[] => (id == null ? [] : [...pathTo(TREE[id] ?? null), id])

/** Plays a whole session the way the training screen does; `misses` are failed on their first showing. */
function playLines(kind: TrainRunKind, positions: TrainPosition[], start: TrainPosition, misses: TrainPosition[] = []) {
  let s = createTrainSession(kind, positions, start)
  let node: TrainPosition = start
  const asked: TrainPosition[] = []
  for (let guard = 0; guard < 100; guard += 1) {
    if (remainingCount(s) === 0) return { session: s, asked }
    const reply = mainReply.get(node)
    if (reply) {
      if (misses.includes(node) && !asked.includes(node)) s = miss(s, node)
      asked.push(node)
      s = good(s, node)
      node = followsLines(s) ? reply : (nextQueuedPosition(s) ?? null)
      continue
    }
    const open = openMoveIds(s, movesById)
    const next = Object.keys(TREE).find((id) => TREE[id] === node && open.has(id))
    node = next ?? nextLinePosition(s, pathTo(node), movesById) ?? null
  }
  throw new Error('session never ends')
}

describe('full repertoire', () => {
  const all = MAIN.map(([p]) => p)

  it('covers every position, second choices included, then ends', () => {
    const { session, asked } = playLines('full', all, null)
    expect(asked).toEqual([null, 'e5', 'Nc6', 'c5', 'd5'])
    expect(summarizeTrainSession(session)).toMatchObject({ total: 5, passed: 5, failed: 0 })
  })

  it('replays the missed positions once the lines are done', () => {
    const { session, asked } = playLines('full', all, null, ['e5', 'c5'])
    expect(asked).toEqual([null, 'e5', 'Nc6', 'c5', 'd5', 'e5', 'c5'])
    expect(summarizeTrainSession(session)).toMatchObject({ total: 5, passed: 3, failed: 2 })
  })

  it('stays inside the selected variation', () => {
    expect(playLines('selection', ['e5', 'Nc6'], 'e5', ['Nc6']).asked).toEqual(['e5', 'Nc6', 'Nc6'])
  })

  it('goes to the closest position when a line is over', () => {
    const s = createTrainSession('full', ['d5', 'Nc6', 'c5'])
    expect(nextLinePosition(s, ['e4', 'e5', 'Nf3'], movesById)).toBe('Nc6')
    expect(nextLinePosition(s, ['e4'], movesById)).toBe('c5')
    expect(nextLinePosition(s, [], movesById)).toBe('d5')
  })
})
