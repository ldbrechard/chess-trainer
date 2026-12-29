import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'

import type { Move } from '../../db/schema'
import {
  compareRepertoiresByLastTrainDesc,
  computeMainLine,
  computeTrainPositionsForRepertoire,
  expectedTrainReplies,
  lineToPgnMoves,
  pvUciToSanLine,
  sanToMoveKeys,
} from './buildHelpers'

function move(partial: Partial<Move> & Pick<Move, 'id' | 'notation' | 'fen'>): Move {
  return {
    repertoireId: 'r1',
    parentId: null,
    comment: '',
    createdAt: '2020-01-01T00:00:00.000Z',
    ...partial,
  }
}

describe('computeTrainPositionsForRepertoire', () => {
  it('includes root when it is White to move for a white repertoire', () => {
    const e4Fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
    const positions = computeTrainPositionsForRepertoire('white', [
      move({ id: 'e4', notation: 'e4', fen: e4Fen, parentId: null }),
    ])
    expect(positions).toContain(null)
  })

  it('includes black reply nodes for a black repertoire', () => {
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
    const afterE5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2'
    const positions = computeTrainPositionsForRepertoire('black', [
      move({ id: 'e4', notation: 'e4', fen: afterE4, parentId: null }),
      move({ id: 'e5', notation: 'e5', fen: afterE5, parentId: 'e4' }),
    ])
    expect(positions).toContain('e4')
  })
})

describe('main line / replies', () => {
  it('follows main-line flags', () => {
    const e4 = move({
      id: 'e4',
      notation: 'e4',
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
      parentId: null,
      isMainLine: true,
    })
    const d4 = move({
      id: 'd4',
      notation: 'd4',
      fen: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq d3 0 1',
      parentId: null,
    })
    const e5 = move({ id: 'e5', notation: 'e5', fen: 'x', parentId: 'e4' })
    expect(computeMainLine([d4, e5, e4])).toEqual([e4, e5])
    expect(computeMainLine([])).toEqual([])
  })

  it('filters expected replies when mainLineOnly', () => {
    const kids = [
      move({ id: 'a', notation: 'e5', fen: 'x', isMainLine: false }),
      move({ id: 'b', notation: 'c5', fen: 'y', isMainLine: true }),
    ]
    expect(expectedTrainReplies(kids, true).map((m) => m.id)).toEqual(['b'])
    expect(expectedTrainReplies(kids, false)).toHaveLength(2)
  })
})

describe('formatting helpers', () => {
  it('formats a line as PGN tokens', () => {
    expect(
      lineToPgnMoves([
        move({ id: '1', notation: 'e4', fen: 'a' }),
        move({ id: '2', notation: 'e5', fen: 'b' }),
      ]),
    ).toBe('1. e4 e5 *')
  })

  it('sorts repertoires by last train day desc', () => {
    const sorted = [
      { lastTrainDayKey: '2024-01-01' },
      { lastTrainDayKey: undefined },
      { lastTrainDayKey: '2024-02-01' },
    ].sort(compareRepertoiresByLastTrainDesc)
    expect(sorted.map((r) => r.lastTrainDayKey)).toEqual(['2024-02-01', '2024-01-01', undefined])
  })

  it('writes an engine line with move numbers, White or Black first', () => {
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
    expect(pvUciToSanLine(new Chess().fen(), ['e2e4', 'e7e5', 'g1f3'])).toBe('1. e4 e5 2. Nf3')
    expect(pvUciToSanLine(afterE4, ['e7e5', 'g1f3', 'b8c6'], 2)).toBe('1... e5 2. Nf3')
    expect(pvUciToSanLine('8/1P5k/8/8/8/8/8/K7 w - - 0 1', ['b7b8n'])).toBe('1. b8=N')
    // A line left from the previous position.
    expect(pvUciToSanLine(afterE4, ['e2e4', 'e7e5'])).toBe('')
  })
})

describe('sanToMoveKeys', () => {
  it('gives the squares of a move, promotions and castling included', () => {
    expect(sanToMoveKeys(new Chess().fen(), 'Nf3')).toEqual({ from: 'g1', to: 'f3' })
    expect(sanToMoveKeys('8/1P5k/8/8/8/8/8/K7 w - - 0 1', 'b8=N')).toEqual({ from: 'b7', to: 'b8' })
    expect(sanToMoveKeys('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'O-O')).toEqual({ from: 'e1', to: 'g1' })
  })

  it('returns null when the move cannot be played', () => {
    expect(sanToMoveKeys(new Chess().fen(), 'Nf6')).toBeNull()
  })
})
